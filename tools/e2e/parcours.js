// Parcours de l'app dans Chromium (Playwright) : le site est servi en local, la météo et les communes sont simulées
// à partir des réponses enregistrées dans tools/fixtures, l'heure est figée.
// Prérequis : tools/e2e/installer.sh. Usage : npm run e2e   (captures d'écran dans tools/e2e/captures/)
// Sur le site en ligne plutôt qu'en local : SB_SITE=https://brunocambianica.github.io/baby/ npm run e2e
// Un seul parcours : npm run e2e -- « début du nom »
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { encodeConfig, householdToConfig } from '../../engine/adapter.js';
import { readJSON, ROOT } from '../load-rules.js';
import { openDb } from '../../api/db.js';
import { newVapidKeys } from '../../api/push.js';
import { createApi } from '../../api/server.js';
import { familyKeys } from '../../app/js/famille.js';

const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = process.env.SB_SITE ?? `http://localhost:${PORT}/baby/`;
const APP = `${BASE}app/`;
const CAPTURES = join(ROOT, 'tools', 'e2e', 'captures');
const FIX = join(ROOT, 'tools', 'fixtures');
const forecast = readJSON(join(FIX, 'forecast-lyon-2026-10-21.json'));
const archives = [2025, 2024, 2023].map((y) => readJSON(join(FIX, `archive-lyon-${y}.json`)));
const LYON = { nom: 'Lyon', code: '69123', codeDepartement: '69', codesPostaux: ['69001'], centre: { type: 'Point', coordinates: [4.8351, 45.758] }, population: 520774 };
const toB64 = (s) => Buffer.from(s, 'binary').toString('base64');
const only = process.argv[2] ?? '';

// Bibliothèques système extraites par installer.sh quand elles manquent (WSL sans droits administrateur).
const LIBS = join(homedir(), '.local', 'share', 'superbebe', 'libs', 'usr', 'lib', 'x86_64-linux-gnu');
const env = existsSync(LIBS) ? { ...process.env, LD_LIBRARY_PATH: `${LIBS}:${process.env.LD_LIBRARY_PATH ?? ''}` } : process.env;

mkdirSync(CAPTURES, { recursive: true });
const server = process.env.SB_SITE ? null : spawn(process.execPath, [join(ROOT, 'tools', 'serve.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
if (server) await new Promise((resolve) => server.stdout.once('data', resolve));
// Chromium complet sans fenêtre (le « headless shell » refuse les notifications du service worker).
const browser = await chromium.launch({ channel: 'chromium', env });

// L'API (api/server.js) en local, avec une base en mémoire, pour les parcours de la famille et des fiches courtes.
const vapid = { ...newVapidKeys(), contact: BASE };
const apiServer = createApi({ db: openDb(':memory:'), origins: [new URL(BASE).origin], site: BASE, vapid, limits: { lecture: 1000, ecriture: 1000 } });
await new Promise((resolve) => apiServer.server.listen(0, '127.0.0.1', resolve));
const API = `http://127.0.0.1:${apiServer.server.address().port}/`;
const withApi = `localStorage.setItem('sb.api', ${JSON.stringify(API)});`;

// Un téléphone : 390 × 844, heure de Paris figée, météo et communes simulées, erreurs de la page relevées.
// `android` : navigateur Android (notifications Web Push possibles dans un onglet) ; `worker` : service worker actif.
// Sans animations par défaut (le téléphone demande moins de mouvement) : les positions mesurées ne bougent pas pendant
// une entrée d'écran ; `motion` les remet, pour le parcours des animations.
// `air` : la réponse qualité de l'air (Open-Meteo), une réponse vide par défaut : l'app répond alors sans indice.
// `meteo` : la réponse météo, celle de Lyon enregistrée par défaut.
async function phone({ at = '2026-10-21T07:30:00+02:00', init, android = false, worker = false, motion = false, air = {}, meteo = forecast } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris',
    reducedMotion: motion ? 'no-preference' : 'reduce',
    userAgent: android
      ? 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'
      : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    serviceWorkers: worker ? 'allow' : 'block',
  });
  await context.route('https://api.open-meteo.com/**', (route) => route.fulfill({ json: meteo }));
  let year = 0;
  await context.route('https://archive-api.open-meteo.com/**', (route) => route.fulfill({ json: archives[year++ % 3] }));
  await context.route('https://geo.api.gouv.fr/**', (route) => route.fulfill({ json: [LYON] }));
  await context.route('https://air-quality-api.open-meteo.com/**', (route) => route.fulfill({ json: air }));
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('favicon') && page.errors.push(m.text()));
  await page.clock.setFixedTime(new Date(at));
  // Liens superbebe-sync: (app ouverte dans Scriptable) : notés dans data-sync au lieu d'être suivis. Chromium
  // ouvrirait sinon une demande d'app externe, invisible, qui avalerait les clics suivants.
  await page.addInitScript(() => {
    const native = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
    Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
      configurable: true,
      get() {
        return this.dataset.sync ?? native.get.call(this);
      },
      set(value) {
        if (String(value).startsWith('superbebe-sync:')) this.dataset.sync = value;
        else native.set.call(this, value);
      },
    });
  });
  if (init) await page.addInitScript(init);
  return page;
}

const household = (children, extra = {}) => ({
  v: 2,
  commune: { nom: 'Lyon', code: '69123', dep: '69', cp: '69001', lat: 45.758, lon: 4.8351 },
  outing_window: { from: '09:00', to: '18:00' }, outing_duration_h: 1, outfit_view: 'dessins',
  children, created: 1, updated: Date.parse('2026-10-20T10:00:00+02:00'), ...extra,
});
const LEO = { id: 'leo111', name: 'Léo', birth: '2026-05', transport: 'poussette', outfit_offset: 0, inventory: {}, room: null };
const ZOE = { id: 'zoe222', name: 'Zoé', birth: '2024-03', transport: 'a_pied', outfit_offset: 0, inventory: {}, room: null };
const seed = (h, extra = {}) => `localStorage.setItem('sb.profil', ${JSON.stringify(JSON.stringify(h))});`
  + Object.entries(extra).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(JSON.stringify(v))});`).join('');
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sb.profil')));

// Journée, carte du ciel : demain, l'heure par heure et la durée sont repliés à l'ouverture, sous « Détails et demain ».
// `hours` les déplie (et attend que l'app l'ait noté : la classe « opened » vient de son écouteur), `fold` les replie,
// `hour` touche une heure de la bande.
async function hours(page) {
  if (await page.locator('.hours-fold[open]').count()) return;
  await page.click('.hours-fold summary');
  await page.waitForSelector('.hours-fold.opened .strip .h-cell');
}
async function fold(page) {
  if (!(await page.locator('.hours-fold[open]').count())) return;
  await page.click('.hours-fold summary');
  await page.waitForSelector('.hours-fold:not([open])');
}
async function hour(page, selector) {
  await hours(page);
  await page.click(`.strip ${selector}`);
}
// Le « quand » de la sortie, en tête de la carte de la tenue (« Maintenant · Jusqu'à 8 h 30 », « 17–18 h · Sortie de
// 1 h »), espaces insécables ramenées à des espaces.
const when = async (page) => (await Promise.all(['.when-btn', '.plan-sub > span:last-child'].map((sel) => page.textContent(sel))))
  .map((t) => t.replace(/\s+/g, ' ').trim()).join(' · ');
// Le mode de sortie, en pastille en tête de la carte de la tenue : une liste (elle s'ouvre en feuille au toucher).
const MODE = '.day select[data-action="transport"]';
const mode = (page, value) => page.selectOption(MODE, value);
// La tenue portée pendant la sortie (sans ce qu'on enlève), en une étape.
const WORN = '.day .wear-group:not(.less) .dress';

let failed = 0;
async function test(name, fn) {
  if (only && !name.includes(only)) return;
  let page = null;
  try {
    await fn((p) => {
      page = p;
      return p;
    });
    if (page?.errors.length) throw new Error(`erreurs dans la page : ${page.errors.join(' | ')}`);
    console.log(`✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${name}\n    ${e.message.split('\n').slice(0, 4).join('\n    ')}`);
    if (page) await page.screenshot({ path: join(CAPTURES, `echec-${name.slice(0, 40).replace(/[^\w]+/g, '-')}.png`), fullPage: true }).catch(() => {});
  } finally {
    await page?.context().close();
  }
}
function assert(cond, message) {
  if (!cond) throw new Error(message);
}
const shot = (page, name) => page.screenshot({ path: join(CAPTURES, `${name}.png`), fullPage: true });
// La nuit : l'onglet Nuit. Le jour à la maison : la carte « À la maison » de l'onglet Journée, dépliée.
async function nuit(page) {
  await page.click('.tabbar [data-value="dedans"]');
  await page.waitForSelector('.sky--room');
}
async function maison(page) {
  await page.click('.tabbar [data-value="dehors"]');
  await page.waitForSelector('.home-fold');
  if (!(await page.locator('.home-fold[open]').count())) await page.click('.home-fold > summary');
  await page.waitForSelector('.home-fold[open] .stepper');
}
// La tenue de la journée à la maison, et la température de la pièce, dans la carte « À la maison ».
const HOME_WEAR = '.home-fold .home-body > .dress .dress-name';
const HOME_TEMP = '.home-fold .stepper .hero-big';

await test('Premier lancement : commune, naissance et prénom, mode ; un enfant enregistré', async (use) => {
  const page = use(await phone());
  await page.goto(APP);
  await page.fill('#commune-q', 'Lyon');
  await page.click('#commune-results button');
  await page.click('text=Continuer');
  await page.selectOption('#birth-month', '05');
  await page.selectOption('#birth-year', '2026');
  await page.fill('#child-name', 'Léo');
  await page.click('text=Continuer');
  assert(!(await page.isVisible('.choice strong:text-is("À pied")')), 'à pied proposé pour un bébé de 5 mois');
  await page.click('text=Porte-bébé');
  await page.click("text=C'est parti");
  await page.waitForSelector('.hero-big');
  const h = await stored(page);
  assert(h.v === 2 && h.children.length === 1 && h.children[0].name === 'Léo' && h.children[0].transport === 'porte_bebe', JSON.stringify(h));
  assert(!(await page.isVisible('.kids')), 'pastilles affichées pour un seul enfant');
  await shot(page, 'l1-premier-lancement');
});

await test('Reprise du profil 0.5 : il devient le premier enfant, garde-robe, chambre et suggestions masquées gardées', async (use) => {
  const v1 = {
    commune: { nom: 'Lyon', code: '69123', dep: '69', cp: '69001', lat: 45.758, lon: 4.8351 }, birth: '2026-05', transport: 'poussette',
    outing_window: { from: '09:00', to: '18:00' }, outing_duration_h: 1, outfit_offset: 1, inventory: { gigoteuse_hiver: ['0-6m'] },
    room: { value: 20.5, at: Date.parse('2026-10-21T07:00:00+02:00') }, created: 5,
  };
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(v1, { 'sb.masques': ['chanceliere:unique'] })} }` }));
  await page.goto(APP);
  await page.waitForSelector('.hero-big');
  const h = await stored(page);
  const c = h.children?.[0];
  assert(h.v === 2 && c && c.outfit_offset === 1 && c.inventory.gigoteuse_hiver[0] === '0-6m' && c.room.value === 20.5, JSON.stringify(h));
  const hidden = await page.evaluate(() => JSON.parse(localStorage.getItem('sb.masques')));
  assert(hidden[0] === `${c.id}|chanceliere:unique`, JSON.stringify(hidden));
  await nuit(page);
  assert((await page.textContent('.hero-big')).includes('20,5'), 'relevé de la chambre perdu');
});

await test('À propos : « Compter mes visites » coupe puis remet la mesure d\'audience de cet appareil', async (use) => {
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(`${APP}#apropos`);
  const row = page.locator('[aria-label="Compter mes visites"]');
  await row.scrollIntoViewIfNeeded();
  assert((await row.locator('[aria-checked="true"]').textContent()) === 'Oui', 'la mesure compte par défaut');
  await shot(page, 'l1-apropos-mesure');
  await row.locator('text=Non').click();
  assert((await page.evaluate(() => localStorage.getItem('skipgc'))) === 't', 'drapeau de coupure absent');
  assert((await row.locator('[aria-checked="true"]').textContent()) === 'Non', 'choix Non non affiché');
  await row.locator('text=Oui').click();
  assert((await page.evaluate(() => localStorage.getItem('skipgc'))) === null, 'drapeau non retiré');
});

await test('Deuxième enfant : fiche, pastilles, tenue et mode propres à chacun', async (use) => {
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(`${APP}#reglages`);
  await page.click('text=Ajouter un enfant');
  await page.fill('#child-name', 'Zoé');
  await page.selectOption('#birth-year', '2024');
  await page.selectOption('#birth-month', '03');
  await page.click('.modes >> text=À pied');
  await page.click('text=Ajouter');
  await page.waitForSelector('text=Ajouter un enfant');
  assert((await page.locator('.group-body a.row[href^="#enfant/"]').count()) === 3, 'deux enfants et « Ajouter » attendus');
  await shot(page, 'l1-reglages');
  // Les réglages sont une page : « Retour » ramène à Journée.
  await page.click('.page-head .back');
  await page.waitForSelector('.kids');
  const chips = await page.locator('.kids button').allTextContents();
  assert(chips.join() === 'Léo,Zoé', chips.join());
  assert((await page.getAttribute('.kids button:nth-child(2)', 'aria-selected')) === 'true', 'le nouvel enfant doit être affiché');
  assert((await page.inputValue(MODE)) === 'a_pied', 'mode à pied non retenu');
  const zoeItems = await page.locator('.day .dress-name').allTextContents();
  assert(!zoeItems.some((t) => /Body|Pyjama|Chancelière/.test(t)), `tenue de Zoé : ${zoeItems.join(', ')}`);
  // Une sortie sous la pluie de midi : l'imperméable, pas l'habillage de la poussette.
  await hour(page, '[data-value="12:00"]');
  const bag = await page.textContent('.bag');
  assert(bag.includes('Imperméable') && !bag.includes('abillage'), `pluie à pied : ${bag}`);
  await shot(page, 'l1-zoe');
  await page.click('.kids >> text=Léo');
  assert((await page.locator(`${MODE} option[value="a_pied"]`).count()) === 0, 'à pied proposé pour Léo');
  const leoItems = await page.locator('.day .dress-name').allTextContents();
  assert(leoItems.some((t) => /Body/.test(t)), `tenue de Léo : ${leoItems.join(', ')}`);
  await shot(page, 'l1-leo');
  // Chambre de chacun.
  await nuit(page);
  await page.click('[aria-label="Monter d\'un demi-degré"]');
  await page.click('.kids >> text=Zoé');
  assert(await page.isVisible("text=C'est la température de sa chambre"), 'relevé de Léo appliqué à Zoé');
  assert(!(await page.isVisible('text=Sur le dos, à plat')), 'repères du nourrisson affichés pour Zoé');
  await shot(page, 'l1-nuit-zoe');
  const h = await stored(page);
  assert(h.children[0].room?.value === 19.5 && !h.children[1].room && !h.children[0].room_day, JSON.stringify(h.children.map((c) => [c.room, c.room_day])));
});

await test('Barre du haut : la pastille de l\'enfant (ses initiales, ou un pictogramme sans prénom) ouvre les réglages, la cloche les rappels', async (use) => {
  const init = (child) => `if (!localStorage.getItem('sb.profil')) { ${seed(household([child], { outing_window: { from: '08:00', to: '18:00' } }))} }`;
  let page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init: init({ ...LEO, name: '' }) }));
  await page.goto(APP);
  await page.waitForSelector('.hero-baby');
  assert((await page.locator('.hero-baby svg').count()) === 1 && !(await page.textContent('.hero-baby')).trim(), `sans prénom : ${await page.textContent('.hero-baby')}`);
  assert((await page.getAttribute('.hero-baby', 'aria-label')) === 'Réglages', await page.getAttribute('.hero-baby', 'aria-label'));
  await page.context().close();
  page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init: init({ ...LEO, name: 'Léo-Paul' }) }));
  await page.goto(APP);
  await page.waitForSelector('.hero-baby');
  assert((await page.textContent('.hero-baby')).trim() === 'LP', await page.textContent('.hero-baby'));
  assert((await page.getAttribute('.hero-baby', 'aria-label')) === 'Réglages de Léo-Paul', await page.getAttribute('.hero-baby', 'aria-label'));
  // Trois onglets ; les réglages sont une page, derrière la pastille, et « Retour » ramène à Journée.
  assert((await page.textContent('.tabbar')).replace(/[\s\d]+/g, '') === 'JournéeNuitAchats', await page.textContent('.tabbar'));
  // Des cibles de 44 px au moins : les deux ronds de 40 px répondent 4 px plus loin que leur dessin.
  for (const sel of ['.hero-baby', '.round-btn', '.hero-place']) {
    const reached = await page.evaluate((s) => {
      const el = document.querySelector(s);
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      return [[-21.5, 0], [21.5, 0], [0, -21.5], [0, 21.5]].every(([dx, dy]) => el.contains(document.elementFromPoint(x + dx, y + dy)));
    }, sel);
    assert(reached, `${sel} : cible de moins de 44 px`);
  }
  await page.click('.hero-baby');
  await page.waitForSelector('.page-head h1:text-is("Réglages")');
  assert(!(await page.locator('.tabbar').count()), 'onglets affichés sur la page des réglages');
  await page.click('.page-head .back');
  await page.waitForSelector('.day');
  // La cloche : les réglages, ouverts sur les rappels ; sans rappel actif, pas de point dessus.
  assert(!(await page.locator('.round-btn .ping').count()), 'point de rappel sans rappel actif');
  await page.click('.round-btn');
  await page.waitForSelector('#reglage-rappel');
  assert(page.url().endsWith('#reglages/rappel') && (await page.locator('#reglage-rappel').boundingBox()).y < 844, page.url());
  await shot(page, 'l1-reglages-rappels');
});

await test('Jour de naissance facultatif : sans lui le 15 du mois, avec lui l\'âge exact ; un jour qui n\'existe pas est oublié', async (use) => {
  // Né en juillet 2026, le 8 novembre : sans le jour (le 15 juillet), 3 mois ; né le 1er juillet, 4 mois.
  const july = { ...LEO, birth: '2026-07' };
  const page = use(await phone({ at: '2026-11-08T10:00:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([july]))} }` }));
  await page.goto(`${APP}#reglages`);
  await page.waitForSelector('text=Ajouter un enfant');
  const label = async () => (await page.locator('a.row[href^="#enfant/"]').first().textContent()).replace(/\s+/g, ' ');
  assert((await label()).includes('3 mois'), await label());
  await page.goto(`${APP}#enfant/${july.id}`);
  assert((await page.locator('#birth-day option').count()) === 32, 'liste des jours : « Jour » puis 31 jours en juillet');
  assert((await page.inputValue('#birth-day')) === '', 'jour inconnu au départ');
  await page.selectOption('#birth-day', '01');
  let h = await stored(page);
  assert(h.children[0].birth === '2026-07-01', JSON.stringify(h.children[0]));
  await page.goto(`${APP}#reglages`);
  await page.waitForSelector('text=Ajouter un enfant');
  assert((await label()).includes('4 mois'), await label());
  // Le 31 juillet, puis juin : le jour 31 n'existe pas, il redevient inconnu et le 15 juin s'applique.
  await page.goto(`${APP}#enfant/${july.id}`);
  await page.selectOption('#birth-day', '31');
  await page.selectOption('#birth-month', '06');
  assert((await page.locator('#birth-day option').count()) === 31 && (await page.inputValue('#birth-day')) === '', 'jour 31 gardé en juin');
  h = await stored(page);
  assert(h.children[0].birth === '2026-06', JSON.stringify(h.children[0]));
  // Novembre est le mois en cours : accepté sans jour ; le 20, jour futur, est refusé et le mois reste enregistré seul.
  await page.selectOption('#birth-month', '11');
  h = await stored(page);
  assert(h.children[0].birth === '2026-11', JSON.stringify(h.children[0]));
  await page.selectOption('#birth-day', '20');
  assert((await page.textContent('.error')).includes('Ce jour est dans le futur'), 'jour futur accepté');
  h = await stored(page);
  assert(h.children[0].birth === '2026-11', `jour futur enregistré : ${JSON.stringify(h.children[0])}`);
  await shot(page, 'l1-fiche-jour-naissance');
});

await test('Fiche d\'un enfant : prénom, naissance et retrait', async (use) => {
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await page.goto(`${APP}#enfant/zoe222`);
  await shot(page, 'l1-fiche-enfant');
  await page.fill('#child-name', 'Zozo');
  await page.press('#child-name', 'Tab');
  await page.selectOption('#birth-year', '2025');
  let h = await stored(page);
  assert(h.children[1].name === 'Zozo' && h.children[1].birth === '2025-03', JSON.stringify(h.children[1]));
  await page.click('text=Retirer Zozo');
  await page.click('text=Toucher à nouveau pour retirer ce profil');
  await page.waitForSelector('text=Ajouter un enfant');
  h = await stored(page);
  assert(h.children.length === 1 && h.children[0].id === 'leo111', JSON.stringify(h.children));
});

await test('Autre parent : lien envoyé, profils reçus après accord, mêmes identifiants', async (use) => {
  const sender = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await sender.goto(`${APP}#reglages`);
  await sender.evaluate(() => {
    navigator.share = undefined;
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
  });
  await sender.click('text=Envoyer les profils');
  const text = await sender.evaluate(() => window.copied);
  const link = text?.match(/https?:\S+#partage=SB1\.[\w-]+/)?.[0];
  assert(link && text.includes('Léo et Zoé'), String(text));
  await sender.context().close();

  const receiver = use(await phone());
  await receiver.goto(link);
  await receiver.waitForSelector('text=Profils reçus');
  const rows = await receiver.locator('.group-body .row').allTextContents();
  assert(rows.length === 2 && rows[1].includes('Zoé') && rows[1].includes('2 ans et demi'), rows.join(' / '));
  await shot(receiver, 'l1-profils-recus');
  await receiver.click('text=Utiliser ces profils');
  await receiver.waitForSelector('.kids');
  const h = await stored(receiver);
  assert(h.children.map((c) => c.id).join() === 'leo111,zoe222' && h.commune.nom === 'Lyon', JSON.stringify(h));
});

await test('Premier lancement chez l\'autre parent : recevoir ses profils plutôt que tout ressaisir', async (use) => {
  const cfg = encodeConfig(householdToConfig(household([LEO, ZOE])), toB64);
  const page = use(await phone());
  await page.goto(APP);
  await page.click("text=L'autre parent utilise déjà Superbébé ? Recevoir ses profils");
  await page.fill('#profiles-link', `${APP}#partage=${cfg}`);
  await page.click('text=Continuer');
  await page.click('text=Utiliser ces profils');
  await page.waitForSelector('.kids');
  assert((await stored(page)).children.length === 2, 'profils non appliqués');
});

await test('Recevoir des profils en collant le lien ; un lien abîmé est refusé', async (use) => {
  const cfg = encodeConfig(householdToConfig(household([LEO, ZOE])), toB64);
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([{ ...LEO, id: 'autre1', name: 'Bébé' }]))} }` }));
  await page.goto(`${APP}#recevoir`);
  await page.fill('#profiles-link', 'bonjour');
  await page.click('text=Continuer');
  assert(await page.isVisible('text=Lien non reconnu'), 'lien abîmé accepté');
  await page.fill('#profiles-link', `Voici : ${APP}#partage=${cfg}`);
  await page.click('text=Continuer');
  assert(await page.isVisible('text=Ils remplacent les réglages de ce téléphone (Lyon : Bébé)'), 'avertissement de remplacement absent');
  await page.click('text=Utiliser ces profils');
  await page.waitForSelector('.kids');
  assert((await stored(page)).children.length === 2, 'profils non appliqués');
});

await test('Widget iPhone : l\'app s\'ouvre sur l\'enfant du widget ; une configuration plus ancienne ne remplace rien', async (use) => {
  const local = household([LEO, ZOE]);
  const older = encodeConfig(householdToConfig({ ...household([{ ...LEO, transport: 'voiture' }]), updated: local.updated - 1000 }), toB64);
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(local)} }` }));
  await page.goto(`${APP}?hote=scriptable&enfant=zoe222#import=${older}`);
  await page.waitForSelector('.kids');
  assert((await page.getAttribute('.kids button:nth-child(2)', 'aria-selected')) === 'true', 'enfant du widget non affiché');
  assert(!page.url().includes('enfant=') && page.url().includes('hote=scriptable'), page.url());
  const h = await stored(page);
  assert(h.children.length === 2 && h.children[0].transport === 'poussette', 'configuration plus ancienne appliquée');
  // Les changements partent vers le widget : configuration v2 et relevés par enfant.
  await nuit(page);
  await page.click('[aria-label="Monter d\'un demi-degré"]');
  const src = await page.getAttribute('#sb-sync', 'data-sync');
  assert(/^superbebe-sync:\?config=SB1\.[\w-]+&rooms=zoe222:19\.5@\d+&rappel=0&avant=0&sorties=[^&]+$/.test(src), src);
  // La sortie par défaut, notée en ouvrant l'app sur Journée, part aussi : le widget montre la même.
  const sorties = JSON.parse(decodeURIComponent(src.split('&sorties=')[1]));
  assert(JSON.stringify(sorties) === '{"2026-10-21":[{"s":"07:30","d":1,"auto":true}]}', JSON.stringify(sorties));
  // La température du jour (carte « À la maison » ; widget Maison) part aussi.
  await maison(page);
  await page.click('[aria-label="Monter d\'un demi-degré"]');
  const both = await page.getAttribute('#sb-sync', 'data-sync');
  assert(/&rooms=zoe222:19\.5@\d+&dayrooms=zoe222:21\.5@\d+&rappel=0&avant=0&sorties=/.test(both), both);
  const newer = encodeConfig(householdToConfig({ ...local, outing_duration_h: 2, updated: Date.now() + 60_000 }), toB64);
  await page.goto(`${APP}?hote=scriptable#import=${newer}`);
  await page.waitForSelector('.hero-big');
  assert((await stored(page)).outing_duration_h === 2, 'configuration plus récente ignorée');
});

await test('App Android : configuration v2 pour la 0.6, v1 de l\'enfant affiché pour une app plus ancienne', async (use) => {
  const bridge = (version) => `window.calls = []; window.SuperbebeAndroid = {
    sync: (c, r) => window.calls.push([c, r]), colors() {}, widgets: () => 1, version: () => '${version}',
    widgetChildren: () => '{"leo111":1}', addWidget: () => true, addChildWidget: (id) => { window.calls.push(['pin', id]); return true; }, share: () => true };`;
  const decode = (c) => JSON.parse(Buffer.from(c.slice(4).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('binary'));
  const page = use(await phone({ init: `${bridge('0.6.0')} if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await page.goto(`${APP}#widget`);
  await page.waitForSelector('text=Le widget de Zoé');
  assert(await page.isVisible('text=Un autre widget de Léo'), 'widget déjà posé de Léo non signalé');
  await page.click('text=Le widget de Zoé');
  let calls = await page.evaluate(() => window.calls);
  assert(calls.some(([a, b]) => a === 'pin' && b === 'zoe222'), JSON.stringify(calls));
  assert(decode(calls[0][0]).v === 2 && decode(calls[0][0]).k.length === 2, 'configuration v2 attendue');
  await page.context().close();

  const old = use(await phone({ init: `${bridge('0.5.1')} if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]), { 'sb.enfant': 'zoe222' })} }` }));
  await old.goto(APP);
  await old.waitForSelector('.hero-big');
  calls = await old.evaluate(() => window.calls);
  const cfg = decode(calls[0][0]);
  assert(cfg.v === 1 && cfg.b === '2024-03' && cfg.t === 'a_pied', JSON.stringify(cfg));
});

await test('App Android 0.13 : widget Maison proposé, relevés notés sur le widget repris par l\'app, relevés du jour transmis', async (use) => {
  // Le widget Maison a noté 23 °C dans la chambre de Léo à 7 h ; l'app ouverte le soir depuis ce widget (Dedans, Nuit) le reprend.
  const noted = Date.parse('2026-10-21T07:00:00+02:00');
  const bridge = `window.calls = []; window.SuperbebeAndroid = {
    sync: (c, r) => window.calls.push(['sync', r]), syncReadings: (json) => window.calls.push(['readings', json]), colors() {}, widgets: () => 1,
    homeWidgets: () => 0, version: () => '0.13.0', widgetChildren: () => '{"leo111":1}', addWidget: () => true, addChildWidget: () => true,
    addHomeWidget: (id) => { window.calls.push(['maison', id]); return true; }, share: () => true, reminderState: () => 'off',
    readings: () => JSON.stringify({ nuit: { leo111: { value: 23, at: ${noted} } }, jour: {} }) };`;
  const page = use(await phone({ at: '2026-10-21T20:30:00+02:00', init: `${bridge} if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await page.goto(`${APP}?enfant=leo111&onglet=maison`);
  await page.waitForSelector('text=Pour la nuit');
  assert((await page.textContent('.hero-big')).startsWith('23,0') && await page.isVisible('text=Un peu chaud pour dormir : au-dessus de 20 °C'), await page.textContent('.hero'));
  assert(!page.url().includes('onglet='), page.url());
  assert((await stored(page)).children[0].room.value === 23, 'relevé du widget non gardé');
  // Sans widget Maison posé, l'onglet Dedans propose de le poser directement.
  await page.click('.promo >> text=Ajouter');
  assert((await page.evaluate(() => window.calls)).some(([k, id]) => k === 'maison' && id === 'leo111'), 'widget Maison non demandé depuis l\'onglet');
  await page.goto(`${APP}#reglages`);
  await page.click('text=Le widget Maison de Zoé');
  assert((await page.evaluate(() => window.calls)).some(([k, id]) => k === 'maison' && id === 'zoe222'), 'widget Maison non demandé');
  await page.context().close();
  // Le jour, le widget Maison touché ouvre Dedans sur le jour : la température de la pièce notée dans l'app part vers
  // les widgets, avec celle de la chambre.
  const day = use(await phone({ at: '2026-10-21T10:00:00+02:00', init: `${bridge} if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await day.goto(`${APP}?enfant=leo111&onglet=maison`);
  await day.waitForSelector('#t-dedans');
  await day.click('[aria-label="Monter d\'un demi-degré"]');
  const calls = await day.evaluate(() => window.calls);
  const last = JSON.parse(calls.filter(([k]) => k === 'readings').at(-1)[1]);
  assert(last.jour.leo111.value === 21.5 && last.nuit.leo111.value === 23, JSON.stringify(last));
});

await test('App Android ancienne (0.8) : pas de widget Maison, la mise à jour est proposée dans les réglages', async (use) => {
  const bridge = `window.SuperbebeAndroid = { sync() {}, colors() {}, widgets: () => 1, version: () => '0.8.0', widgetChildren: () => '{}',
    addWidget: () => true, addChildWidget: () => true, share: () => true, reminder: () => 'off', reminderState: () => 'off' };`;
  const page = use(await phone({ init: `${bridge} if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(`${APP}#reglages`);
  await page.waitForSelector('text=Widget Maison : mettre à jour l\'app Android');
  const latest = (await (await fetch(`${BASE}dist/android-version.json`)).json());
  const link = page.locator('a.row', { hasText: 'Widget Maison' });
  assert((await link.getAttribute('href')).endsWith(`dist/superbebe-android.apk?v=${latest.versionCode}`), await link.getAttribute('href'));
  assert((await link.textContent()).includes(`0.8.0 → ${latest.versionName}`), await link.textContent());
  // Deux versions, deux noms : celle de l'app, et l'app Android à mettre à jour, de la version installée à la publiée.
  assert(await page.isVisible('text=Version de l\'app'), 'version de l\'app absente');
  const update = await page.textContent('a.row:has-text("Mettre à jour l\'app Android") .value');
  assert(update === `0.8.0 → ${latest.versionName}`, update);
  // « Rechercher une mise à jour » vérifie aussi l'APK et le dit.
  await page.click('[data-action="check-update"]');
  await page.waitForSelector('.toast');
  assert((await page.textContent('.toast')).includes(`L'app Android ${latest.versionName} est prête`), await page.textContent('.toast'));
  assert(!(await page.isVisible('text=Le widget Maison')), 'widget Maison proposé à une app qui ne l\'a pas');
  // L'onglet Dedans le dit aussi, avec la version installée et le lien de mise à jour.
  await page.goto(APP);
  await page.click('.tabbar [data-value="dedans"]');
  await page.waitForSelector('.promo >> text=Le widget Maison');
  const card = await page.textContent('.promo');
  assert(card.includes(`0.8.0 → ${latest.versionName}`) && card.includes('Mettre à jour l\'app'), card);
  assert((await page.getAttribute('.promo a.link', 'href')).endsWith(`dist/superbebe-android.apk?v=${latest.versionCode}`), await page.getAttribute('.promo a.link', 'href'));
});

await test('Android, version navigateur : le widget Maison renvoie vers l\'app Android, et les réglages disent où l\'on est', async (use) => {
  const page = use(await phone({ android: true, at: '2026-10-21T10:00:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(APP);
  await page.click('.tabbar [data-value="dedans"]');
  await page.waitForSelector('.promo >> text=Le widget Maison');
  const open = await page.getAttribute('.promo a.link', 'href');
  assert(open.startsWith('intent://config/SB1.') && open.includes('package=fr.superbebe.widget') && open.includes('superbebe-android.apk'), open);
  await page.goto(`${APP}#reglages`);
  await page.waitForSelector('text=Ouvert dans');
  assert((await page.textContent('.row:has-text("Ouvert dans") .value')) === 'navigateur', await page.textContent('.row:has-text("Ouvert dans")'));
  assert(await page.isVisible("text=Ouvrir l'app Android Superbébé") && await page.isVisible('text=Ici, c\'est la version navigateur'), 'lien vers l\'app Android absent');
});

await test('Assistant du widget iPhone : un widget par enfant, choisi par son prénom', async (use) => {
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await page.goto(`${APP}#widget`);
  await page.waitForSelector('text=Parameter');
  const hint = await page.textContent('.step:last-child .fine');
  assert(hint.includes('Léo ou Zoé'), hint);
  assert((await page.textContent('.w-head')).startsWith('Léo · Lyon'), await page.textContent('.w-head'));
});

await test('Journée : maintenant par défaut, la sortie idéale d\'un toucher, la sortie choisie dans la bande des heures, sa tenue, son sac, en rentrant, 30 minutes', async (use) => {
  const page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  // La carte du ciel, d'un coup d'œil : la sortie idéale en pastille, le ciel dessiné, la température en très grand, le
  // ressenti, puis seulement ce qui demande une précaution ; sans « Pourquoi ? » ; les initiales en haut à droite.
  const sky = (await page.textContent('.now')).replace(/\s+/g, ' ').trim();
  assert(!(await page.locator('.now-when').count()) && (await page.textContent('.now-temp')).trim() === '6°', sky);
  assert((await page.textContent('.now-feels')).replace(/\s/g, ' ').trim() === 'Ressenti 4°' && (await page.locator('.now-art svg').count()) === 1, sky);
  assert((await page.textContent('.conds.alerts')).replace(/\s/g, ' ').includes('Averse possible · 25 %'), await page.textContent('.conds.alerts'));
  assert((await page.textContent('.ideal-label')).trim() === 'Sortie idéale', await page.textContent('.ideal-label'));
  assert((await page.textContent('.ideal-when')).replace(/\s/g, '') === '17–18h', await page.textContent('.ideal'));
  assert(!(await page.locator('.hero .why-btn, .hero-why').count()), '« Pourquoi ? » encore affiché dans le ciel');
  assert((await page.textContent('.hero-baby')).trim() === 'L', `pastille : ${await page.textContent('.hero-baby')}`);
  const order = (list) => page.evaluate((sels) => sels.map((sel) => document.querySelector(sel))
    .every((el, k, all) => el && (k === 0 || Boolean(all[k - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))), list);
  assert(await order(['.sky .ideal', '.sky .now', '.sky .conds.alerts', '.sky .hours-fold']), 'ciel : sortie idéale, temps, précautions, détails');
  // La carte de la tenue : quand (« Maintenant », jusqu'à quelle heure) et le mode de sortie en tête, puis la tenue, le
  // sac, et la fiche du jour à son pied. Demain, l'heure par heure et la durée restent repliés dans le ciel tant qu'on ne
  // les demande pas (« Détails et demain »), et la tenue tient au premier écran.
  assert((await page.textContent('#t-dehors')).trim() === 'Maintenant', await page.textContent('#t-dehors'));
  assert(await order(['.day .when-btn', '.day .mode-pick', '.day .wear', '.day .bag', '.day [data-action="share-fiche"]']), 'carte : quand, mode, tenue, sac, fiche');
  assert(!(await page.isVisible('.strip')) && await page.isVisible('.hours-toggle .if-closed') && (await page.textContent('.hours-toggle .if-closed')).trim() === 'Détails et demain', 'heure par heure dépliée d\'office');
  const bar = (await page.locator('.tabbar').boundingBox()).y;
  assert((await page.locator(`${WORN} .dress-ico`).first().boundingBox()).y + 60 <= bar, 'tenue de la sortie sous la barre d\'onglets');
  await shot(page, 'l2-sortie-maintenant-defaut');
  // « Maintenant ⌄ » déplie les détails du ciel : demain, l'heure par heure, la durée.
  await page.click('.when-btn');
  await page.waitForSelector('.hours-fold[open] .strip .h-cell');
  assert(await page.isVisible('.strip') && await page.isVisible('.dur') && await page.isVisible('.days') && await page.isVisible('.hours-toggle .if-open') && (await page.textContent('.hours-toggle .if-open')).trim() === 'Masquer', 'détails non dépliés');
  assert(await order(['.hours-fold .days', '.hours-fold .conds', '.hours-fold .strip', '.hours-fold .dur']), 'détails : jour, conditions, heures, durée');
  // La première heure de la bande garde sa marge à gauche (elle ne colle pas au bord de la carte).
  const gap = await page.evaluate(() => document.querySelector('.strip .h-cell').getBoundingClientRect().left - document.querySelector('.sky').getBoundingClientRect().left);
  assert(gap >= 12, `première heure à ${gap} px du bord de la carte`);
  // Votre sortie : maintenant, d'une heure, tant qu'on n'en a pas choisi ; la bande part de l'heure en cours.
  const cells = await page.locator('.strip .h-time').allTextContents();
  assert(cells[0] === '7 h' && (await page.textContent('.strip .h-cell:first-child .h-flag')) === 'en cours', cells.join());
  assert((await page.getAttribute('.strip [aria-checked="true"]', 'data-value')) === '07:00', 'sortie par défaut : maintenant');
  assert((await when(page)) === 'Maintenant · Jusqu\'à 8 h 30' && !(await page.locator('.plan-sub .chip').count()), await when(page));
  assert((await page.getAttribute('.dur [aria-checked="true"]', 'data-value')) === '1', 'une heure par défaut');
  // La sortie par défaut est notée dès qu'on la voit : maintenant, pour la durée réglée.
  const noted = await page.evaluate(() => JSON.parse(localStorage.getItem('sb.sorties')));
  assert(JSON.stringify(noted) === '{"2026-10-27":[{"s":"07:30","d":1,"auto":true}]}', JSON.stringify(noted));
  await shot(page, 'l2-sortie-details');
  // La sortie idéale d'un toucher, depuis le ciel : la sortie y part (la carte de la tenue le dit), la bande s'ouvre dessus.
  await page.click('.pick-btn');
  assert((await when(page)) === '17–18 h · Sortie de 1 h' && (await page.textContent('.plan-sub .chip')).trim() === 'Sortie idéale', await when(page));
  assert(!(await page.isVisible('.pick-btn')), '« Choisir » encore proposé');
  assert((await page.textContent('.now-when')).replace(/\s/g, ' ').trim() === 'À 17 h', `le ciel ne suit pas l'heure choisie : ${await page.textContent('.now-when')}`);
  const inView = await page.evaluate(() => {
    const strip = document.querySelector('.strip');
    const a = strip.getBoundingClientRect();
    const b = strip.querySelector('[aria-checked="true"]').getBoundingClientRect();
    return b.left >= a.left && b.right <= a.right;
  });
  assert(inView, 'créneau idéal hors de la bande visible');
  // Une sortie à 8 h : la tenue de 8 h, complète (le dessous change aussi), au premier écran.
  await hour(page, '[data-value="08:00"]');
  assert((await when(page)) === '8–9 h · Sortie de 1 h', await when(page));
  const names = await page.locator(`${WORN} .dress-name`).allTextContents();
  assert(names.includes('Combi pilote') && names.includes('Bonnet') && !(await page.locator(`${WORN} .plus`).count()), names.join());
  assert((await page.textContent('.day')).includes('Tenue complète : le dessous change aussi'), 'tenue complète non dite');
  // En rentrant : la combinaison et le bonnet, même s'il dort ; le dessous de la maison aussi. Une ligne, sans redessiner les pièces.
  const back = (await page.textContent('.day .homecoming')).toLowerCase();
  assert(back.includes('en rentrant') && back.includes('combi pilote') && back.includes('bonnet') && back.includes('le dessous change aussi'), back);
  assert(!(await page.locator('.day .homecoming .dress').count()), 'en rentrant : les pièces redessinées');
  // Détails repliés (« Masquer »), la tenue revient au premier écran.
  await fold(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  assert(!(await page.isVisible('.strip')), 'heure par heure encore affichée');
  assert((await page.locator(`${WORN} .dress-ico`).first().boundingBox()).y + 60 <= bar, 'tenue de la sortie sous la barre d\'onglets');
  // 23 % d'averse (« averse possible ») : l'habillage pluie, seul dans le sac, sans changement de tenue en route.
  const bagItems = (await page.locator('.bag .bag-list li strong').allTextContents()).map((t) => t.trim());
  assert(bagItems.length === 1 && bagItems[0] === 'Habillage pluie', bagItems.join());
  assert(await page.isVisible('text=Touchez sa nuque, pas ses mains'), 'geste de la nuque absent');
  await shot(page, 'l2-sortie-matin');
  // Quatre heures à partir de 10 h : un changement en route, et le gilet dans le sac pour ce moment-là.
  await hour(page, '[data-value="10:00"]');
  await page.click('.dur [data-value="4"]');
  assert((await stored(page)).outing_duration_h === 4, 'durée non gardée');
  assert((await when(page)) === '10–14 h · Sortie de 4 h' && (await page.locator('.strip .h-cell.sel').count()) === 4, await when(page));
  const steps = await page.locator('.day .timeline .tl-head strong').allTextContents();
  assert(steps.length === 2 && steps[0] === 'Dès 10 h' && /^Vers 12 h · plus doux/.test(steps[1]), steps.join(' / '));
  const bag = await page.textContent('.bag');
  assert(bag.includes('Gilet') && /pour 12 h/i.test(bag), bag);
  // La bande défile dans la carte, la page ne s'élargit pas.
  const width = await page.evaluate(() => [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]);
  const strip = await page.evaluate(() => { const h = document.querySelector('.strip'); return [h.scrollWidth, h.clientWidth]; });
  assert(width[0] === width[1] && strip[0] > strip[1], `page ${width.join(' / ')}, heures ${strip.join(' / ')}`);
  await shot(page, 'l2-sortie-4h');
  // La sortie choisie est gardée pour ce jour-là.
  await page.reload();
  await page.waitForSelector('.day');
  assert((await when(page)) === '10–14 h · Sortie de 4 h', 'sortie choisie oubliée');
  // 30 minutes : le moteur prend l'heure entamée ; les widgets et les versions plus anciennes gardent 1 h.
  await hours(page);
  await page.click('.dur [data-value="0.5"]');
  const h = await stored(page);
  assert(h.outing_short === true && h.outing_duration_h === 1, JSON.stringify([h.outing_short, h.outing_duration_h]));
  assert((await when(page)) === '10 h – 10 h 30 · Sortie de 30 min' && (await page.locator('.strip .h-cell.sel').count()) === 1, await when(page));
  await page.click('.dur [data-value="2"]');
  assert((await stored(page)).outing_short === false && (await when(page)) === '10–12 h · Sortie de 2 h', await when(page));
});

await test('Journée à 14 h : maintenant, sans les heures passées ; la sortie finie, son retour en tête et « C\'était juste ? » sur elle', async (use) => {
  const page = use(await phone({ at: '2026-10-27T14:00:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  const cells = await page.locator('.strip .h-time').allTextContents();
  assert(cells[0] === '14 h' && !cells.includes('8 h'), cells.join());
  assert((await when(page)) === 'Maintenant · Jusqu\'à 15 h', await when(page));
  // Toucher l'heure en cours : on part maintenant, la sortie est notée.
  await hour(page, '.h-cell:first-child');
  assert((await when(page)) === 'Maintenant · Jusqu\'à 15 h', await when(page));
  assert(!(await page.isVisible('.feedback')), '« C\'était juste ? » avant la fin de la sortie');
  const names = await page.locator(`${WORN} .dress-name`).allTextContents();
  assert(names.includes('Gilet') && !names.includes('Combi pilote'), names.join());
  await shot(page, 'l2-sortie-maintenant');
  // Sortie commencée : elle reste « Maintenant » jusqu'à sa fin.
  await page.clock.setFixedTime(new Date('2026-10-27T14:40:00+01:00'));
  await page.reload();
  await page.waitForSelector('.day');
  assert((await when(page)) === 'Maintenant · Jusqu\'à 15 h', `en cours : ${await when(page)}`);
  assert(!(await page.isVisible('.feedback')), '« C\'était juste ? » pendant la sortie');
  // Finie : son retour en tête, ce qu'on lui enlève en rentrant, puis « C'était juste ? » sur cette sortie.
  await page.clock.setFixedTime(new Date('2026-10-27T15:10:00+01:00'));
  await page.reload();
  await page.waitForSelector('.day');
  assert((await when(page)) === 'Maintenant · Jusqu\'à 16 h 10', `après : ${await when(page)}`);
  assert((await page.textContent('#t-retour')).replace(/\s/g, ' ').trim() === 'Retour de la sortie de 14 h à 15 h', await page.textContent('#t-retour'));
  assert(await page.evaluate(() => Boolean(document.querySelector('.back-card').compareDocumentPosition(document.querySelector('.day')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'retour pas en tête');
  const back = await page.textContent('.back-card');
  assert(back.includes('En rentrant') && back.includes('Gilet') && back.includes('Pendant la sortie, Léo avait'), back);
  await shot(page, 'l2-retour');
  await page.click('.back-card .fb[data-value="juste"]');
  const entry = (await stored(page)).children[0].feedback['2026-10-27'];
  assert(entry?.v === 'juste' && entry.s === '14:00' && entry.d === 1 && entry.f.length === 2, JSON.stringify(entry));
  // Rentré depuis peu : ouvrir l'app ne note pas de nouvelle sortie.
  assert((await page.evaluate(() => JSON.parse(localStorage.getItem('sb.sorties'))['2026-10-27'].length)) === 1, 'sortie notée en rentrant');
  // Plus tard, la question reste, à sa place, sur cette sortie (une réponse par jour).
  await page.clock.setFixedTime(new Date('2026-10-27T17:30:00+01:00'));
  await page.reload();
  await page.waitForSelector('.feedback');
  assert(!(await page.isVisible('.back-card')) && (await page.textContent('#t-retour')).replace(/\s/g, ' ').includes('Pendant la sortie de 14 h à 15 h, Léo avait'), await page.textContent('#t-retour'));
  assert((await page.getAttribute('.fb[data-value="juste"]', 'aria-pressed')) === 'true', 'réponse oubliée');
});

await test('Retour d\'une sortie qui n\'a pas eu lieu (heure touchée pour regarder) : « Pas sorti ? Masquer » l\'oublie, avec sa réponse', async (use) => {
  const page = use(await phone({ at: '2026-10-27T11:00:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  await hour(page, '.h-cell:nth-child(3)');
  assert((await when(page)) === '13–14 h · Sortie de 1 h', await when(page));
  await page.clock.setFixedTime(new Date('2026-10-27T14:10:00+01:00'));
  await page.reload();
  await page.waitForSelector('.back-card');
  assert((await page.textContent('#t-retour')).replace(/\s/g, ' ').trim() === 'Retour de la sortie de 13 h à 14 h', await page.textContent('#t-retour'));
  await page.click('.back-card .fb[data-value="juste"]');
  await shot(page, 'l2-retour-masquer');
  await page.click('[data-action="not-out"]');
  assert(!(await page.isVisible('.back-card')), 'retour toujours affiché');
  assert(!(await stored(page)).children[0].feedback?.['2026-10-27'], 'réponse gardée');
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('sb.sorties'))['2026-10-27'] ?? []);
  assert(!kept.some((o) => o.s === '13:00'), JSON.stringify(kept));
  // Plus de sortie finie : la sortie par défaut, maintenant, et rien à demander avant sa fin.
  assert((await when(page)) === 'Maintenant · Jusqu\'à 15 h 10', await when(page));
  assert(!(await page.isVisible('.feedback')), '« C\'était juste ? » après « Masquer »');
  assert(kept.length === 1 && kept[0].s === '14:10' && kept[0].auto, JSON.stringify(kept));
});

await test('« C\'était juste ? » : une réponse par jour, la tendance proposée après deux « trop chaud », dans les retours de test', async (use) => {
  const before = { '2026-10-25': { v: 'chaud', t: 'poussette', b: 'froid', f: [4, 15], o: 0 } };
  const page = use(await phone({ at: '2026-10-27T13:00:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([{ ...LEO, feedback: before }], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  // Sans heure touchée, la sortie par défaut (maintenant, une heure) : rien à demander avant sa fin.
  assert(!(await page.isVisible('.feedback')), '« C\'était juste ? » avant la fin de la sortie par défaut');
  // Finie : la question porte sur elle, à sa place (une sortie par défaut n'a peut-être été qu'un coup d'œil).
  await page.clock.setFixedTime(new Date('2026-10-27T14:05:00+01:00'));
  await page.reload();
  await page.waitForSelector('.feedback');
  assert((await page.textContent('#t-retour')).replace(/\s/g, ' ').trim() === 'Pendant la sortie de 13 h à 14 h, Léo avait…' && !(await page.isVisible('.back-card')), await page.textContent('#t-retour'));
  await page.click('.fb[data-value="chaud"]');
  assert((await page.getAttribute('.fb[data-value="chaud"]', 'aria-pressed')) === 'true', 'réponse non marquée');
  let h = await stored(page);
  const entry = h.children[0].feedback['2026-10-27'];
  assert(entry?.v === 'chaud' && entry.t === 'poussette' && entry.o === 0 && entry.f.length === 2 && entry.s === '13:00' && entry.d === 1 && entry.a === 1, JSON.stringify(entry));
  // Deux « trop chaud » en 7 jours : un cran plus léger, proposé puis appliqué.
  await page.click('[data-action="feedback-tendance"]');
  h = await stored(page);
  assert(h.children[0].outfit_offset === -1, `tendance ${h.children[0].outfit_offset}`);
  assert(!(await page.isVisible('[data-action="feedback-tendance"]')), 'tendance encore proposée');
  await shot(page, 'l2-cetait-juste');
  // Toucher la même réponse la retire.
  await page.click('.fb[data-value="chaud"]');
  assert(!(await stored(page)).children[0].feedback['2026-10-27'], 'réponse non retirée');
  await page.click('.fb[data-value="juste"]');
  // Dans les retours de test : le compte et le détail, sans prénom.
  await page.goto(`${APP}#reglages`);
  await page.evaluate(() => { window.copied = ''; navigator.clipboard.writeText = (t) => { window.copied = t; return Promise.resolve(); }; });
  await page.click('[data-action="copy-report"]');
  const report = await page.evaluate(() => window.copied);
  assert(/Tenues jugées : 2 réponse\(s\), 1 juste\(s\) \(50 %\)/.test(report) && /sortie 13.h 1.h \(par défaut\)/.test(report) && !report.includes('Léo'), report);
});

await test('Portage sûr : couverture jamais sur le visage, cinq repères dépliés avant 4 mois, rien en poussette', async (use) => {
  const young = { ...LEO, birth: '2026-08', transport: 'porte_bebe' };
  const page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([young], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  // Une sortie au froid du matin : la couverture de portage est dans la tenue.
  await hour(page, '[data-value="08:00"]');
  const tip = (await page.textContent('.day .notes li.official-tip')).replace(/\u00a0/g, ' ').trim();
  assert(tip.startsWith('Couverture de portage : jamais sur son visage') && tip.includes('Santé Canada') && tip.includes('INSPQ'), tip);
  // Avant 4 mois, les cinq repères de Santé Canada sont dépliés ; repliés par le parent, ils le restent.
  assert(await page.isVisible('.carrier-guide[open]') && (await page.locator('.carrier-guide .principles li').count()) === 5, 'repères non dépliés');
  await page.click('.carrier-guide summary');
  await page.click('[data-action="day"][data-value="demain"]');
  await page.click('[data-action="day"][data-value="aujourdhui"]');
  assert(!(await page.isVisible('.carrier-guide[open]')), 'repères dépliés à nouveau');
  await shot(page, 'l2-portage-sur');
  // En poussette : ni repère du portage, ni carte.
  await mode(page, 'poussette');
  assert(!(await page.locator('.carrier-guide').count()) && !(await page.locator('.official-tip').count()), 'repères du portage en poussette');
});

// Une prévision de l'air aux heures de la météo enregistrée : indice `aqi` partout, ozone `o3` le 27 octobre de 14 h à 17 h.
const airAt = ({ aqi, o3 = 40, day = '2026-10-27' }) => ({
  hourly: {
    time: forecast.hourly.time,
    european_aqi: forecast.hourly.time.map(() => aqi),
    ozone: forecast.hourly.time.map((t) => (t.startsWith(day) && t.slice(11, 13) >= '14' && t.slice(11, 13) < '17' ? o3 : 40)),
    nitrogen_dioxide: forecast.hourly.time.map(() => 30),
    pm10: forecast.hourly.time.map(() => 20),
  },
});

await test('Qualité de l\'air : l\'indice de la prévision dans les détails du ciel, sous le ciel dès qu\'il est mauvais ; un pic d\'ozone prévu écarte l\'après-midi, avec le repère Santé.fr ; sans réponse, rien', async (use) => {
  const init = `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }`;
  // Air dégradé (indice européen 45), sans pic : l'indice dans les détails du ciel (sous le ciel, seulement ce qui
  // demande une précaution), aucun repère pollution.
  const FULL = '.hours-fold .conds';
  let page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init, air: airAt({ aqi: 45 }) }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  let sub = (await page.textContent(FULL)).replace(/\u00a0/g, ' ');
  assert(sub.includes('Air dégradé') && !(await page.textContent('.conds.alerts')).includes('Air '), sub);
  assert((await page.textContent('.ideal-when')).replace(/\s/g, '') === '17–18h', await page.textContent('.ideal-when'));
  assert(!(await page.locator('.card.official').allTextContents()).join().includes('Ozone'), 'repère ozone sans pic');
  await page.context().close();
  // Ozone prévu à 200 µg/m³ l'après-midi : plus de créneau de 12 h à 18 h, et le repère Santé.fr dit que c'est une prévision.
  page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init, air: airAt({ aqi: 85, o3: 200 }) }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  sub = (await page.textContent(FULL)).replace(/\u00a0/g, ' ');
  assert(sub.includes('Air très mauvais') && (await page.textContent('.conds.alerts')).replace(/\u00a0/g, ' ').includes('Air très mauvais'), sub);
  const big = (await page.textContent('.ideal-when')).replace(/\s/g, '');
  const startHour = Number(big.match(/^(\d+)/)?.[1]);
  assert(startHour < 12, `créneau ${big} dans l'après-midi d'ozone`);
  const official = page.locator('.card.official', { hasText: 'Ozone' });
  assert(await official.count() === 1, 'repère ozone absent');
  await official.locator('summary').click();
  const body = (await official.textContent()).replace(/\u00a0/g, ' ');
  assert(body.includes('Ozone prévu à 200 µg/m³') && body.includes('prévision Copernicus') && body.includes('Santé.fr'), body);
  await shot(page, 'l2-air-ozone-prevu');
  await page.context().close();
  // Réponse d'air vide (service en panne) : l'app répond comme avant, sans indice.
  page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  sub = await page.textContent(FULL);
  assert(!sub.includes('Air '), sub);
});

await test('Pluie : l\'habillage pluie dès l\'averse possible ; par pluie probable, le porte-bébé déconseillé sans parapluie', async (use) => {
  // La météo de Lyon, 55 % de risque de pluie toute la journée (« pluie probable »).
  const wet = { ...forecast, hourly: { ...forecast.hourly, precipitation_probability: forecast.hourly.precipitation_probability.map(() => 55) } };
  const init = `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }`;
  const page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init, meteo: wet }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  // La pluie probable dès le départ : le ciel dessiné et son mot la disent (pas de pastille en double sous le ciel), le
  // détail donne le risque.
  assert((await page.textContent('.hours-fold .conds')).replace(/\s/g, ' ').includes('Pluie probable · 55 %'), await page.textContent('.hours-fold .conds'));
  assert((await page.textContent('.now-sky')).trim() === 'Pluie' && !(await page.locator('.conds.alerts').count()), `ciel : ${await page.textContent('.now-sky')}`);
  const bag = (await page.textContent('.day .bag')).replace(/\s+/g, ' ');
  assert(bag.includes('Habillage pluie'), bag);
  const tips = async () => (await page.locator('.day .notes li').allTextContents()).join(' | ').replace(/\u00a0/g, ' ');
  assert(!(await tips()).includes('sans parapluie'), await tips());
  await shot(page, 'l2-pluie-poussette');
  await mode(page, 'porte_bebe');
  assert((await tips()).includes('porte-bébé déconseillé sans parapluie'), await tips());
  assert((await page.textContent('.day .bag')).includes('Parapluie'), await page.textContent('.day .bag'));
  assert(!(await page.textContent('.day .bag')).includes('Cape'), 'cape de pluie encore proposée en porte-bébé');
  // Le repère officiel de Santé Canada accompagne le déconseil : rien ne recouvre le bébé.
  assert((await tips()).includes('jamais sur son visage'), await tips());
  await shot(page, 'l2-pluie-porte-bebe');
});

await test('Soleil : en poussette, le pare-soleil dans le sac et jamais de linge dessus ; en porte-bébé, le chapeau, nuque couverte', async (use) => {
  // La météo de Lyon, indice UV 5 toute la journée.
  const sunny = { ...forecast, hourly: { ...forecast.hourly, uv_index: forecast.hourly.uv_index.map(() => 5) } };
  const init = `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }`;
  const page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init, meteo: sunny }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  const bag = (await page.textContent('.day .bag')).replace(/\s+/g, ' ');
  assert(bag.includes('Pare-soleil') && bag.includes('soleil'), bag);
  const official = (await page.locator('.card.official').allTextContents()).join(' ').replace(/\u00a0/g, ' ');
  assert(official.includes('Jamais de linge ni de couverture sur la poussette') && official.includes('Luxembourg'), official);
  assert(official.includes('À l\'abri du soleil direct') || official.includes('Pas de soleil direct'), official);
  await shot(page, 'l2-soleil-poussette');
  // En porte-bébé, une sortie à 14 h (17° ressentis) : pas de pare-soleil, le conseil du chapeau (nuque couverte), plus
  // de linge sur la poussette. Le matin (4° ressentis, bonnet), pas de conseil du chapeau.
  await mode(page, 'porte_bebe');
  const cold = (await page.locator('.day .notes li').allTextContents()).join(' | ');
  assert(!cold.includes('nuque couverte'), cold);
  await hour(page, '[data-value="14:00"]');
  const bag2 = (await page.locator('.day .bag').allTextContents()).join(' ');
  assert(!bag2.includes('Pare-soleil'), bag2);
  const tips = (await page.locator('.day .notes li').allTextContents()).join(' | ').replace(/\u00a0/g, ' ');
  assert(tips.includes('nuque couverte'), tips);
  const official2 = (await page.locator('.card.official').allTextContents()).join(' ');
  assert(!official2.includes('Jamais de linge'), official2);
  await shot(page, 'l2-soleil-porte-bebe');
});

await test('Garde-robe réelle : le gilet chaud qu\'il a plutôt que le pull qu\'il n\'a pas, et la pièce qui manque', async (use) => {
  const page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([{ ...LEO, inventory: { gilets_chauds: ['6m'] } }], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  await hour(page, '[data-value="08:00"]');
  const first = await page.locator(`${WORN} .dress-name`).allTextContents();
  assert(first.includes('Gilet chaud') && !first.includes('Pull'), first.join());
  assert((await page.textContent('.day .swap-notes')).includes("Gilet chaud plutôt que pull : c'est ce qu'il a"), await page.textContent('.day .swap-notes'));
  // La pièce touchée le dit aussi, et mène à la garde-robe.
  await page.click(`${WORN} .dress-btn[data-value="gilet_chaud"]`);
  assert((await page.textContent('.piece-now')).includes("c'est ce qu'il a dans sa taille"), await page.textContent('.piece-now'));
  await page.click('.piece-now [data-action="open-wardrobe"]');
  await page.waitForSelector('.wardrobe[open]');
  assert(await page.isVisible('text=Gilets et pulls') && (await page.getAttribute('[data-value="prevoir"]', 'aria-selected')) === 'true', 'garde-robe non ouverte');
  // Gilets et pulls : jamais suggérés à l'achat.
  assert(!(await page.locator('.buy h3', { hasText: /Gilets|Pulls/ }).count()), 'gilet ou pull suggéré à l\'achat');
  // Sans gilet chaud ni pull dans sa taille : le pull conseillé, et ce qui manque.
  await page.click('.cat:has-text("Gilets chauds") .step-btn[data-value="-1"]');
  await page.click('.cat:has-text("Gilets fins") .step-btn[data-value="1"]');
  await page.click('.tabbar [data-value="dehors"]');
  const after = await page.locator(`${WORN} .dress-name`).allTextContents();
  assert(after.includes('Pull'), after.join());
  assert((await page.textContent('.day .swap-notes')).includes('Pas de pull dans sa taille'), await page.textContent('.day .swap-notes'));
  await shot(page, 'l7-garde-robe-reelle');
});

await test('Fiche du jour : image et lien envoyés, page lisible sans l\'app, sans nom de famille ni commune', async (use) => {
  const page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  await page.evaluate(() => {
    navigator.canShare = (data) => Boolean(data?.files?.length);
    navigator.share = async (data) => {
      window.shared = { text: data.text, file: data.files?.[0] ? { name: data.files[0].name, size: data.files[0].size, type: data.files[0].type } : null };
      window.sharedImage = data.files?.[0] ? await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(data.files[0]);
      }) : null;
    };
  });
  await page.click('.day [data-action="share-fiche"]');
  await page.waitForFunction(() => window.shared);
  const shared = await page.evaluate(() => window.shared);
  assert(shared.file?.type === 'image/png' && shared.file.size > 20000, JSON.stringify(shared.file));
  assert(shared.text.startsWith('Léo · mardi 27 octobre') && shared.text.includes('Vers 11 h : enlever') && !shared.text.includes('Lyon'), shared.text);
  const image = await page.evaluate(() => window.sharedImage);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(join(CAPTURES, 'l2-fiche-image.png'), Buffer.from(image.split(',')[1], 'base64'));
  const link = shared.text.match(/https?:\S+#f=F1\.[\w-]+/)?.[0];
  assert(link, 'lien de la fiche absent');
  const reader = await page.context().newPage();
  reader.errors = [];
  reader.on('pageerror', (e) => page.errors.push(e.message));
  await reader.goto(link);
  await reader.waitForSelector('.dress');
  const body = await reader.textContent('body');
  assert(body.includes('Léo') && body.includes('Vers 11 h') && body.includes('Dans le sac') && body.includes('Touchez sa nuque'), body.slice(0, 300));
  assert(!body.includes('Lyon'), 'commune dans la fiche');
  await reader.screenshot({ path: join(CAPTURES, 'l2-fiche-page.png'), fullPage: true });
});

await test('Fiche du jour dans l\'app Android 0.7 : l\'image part par le pont, avec le texte et le lien', async (use) => {
  const init = `window.calls = []; window.SuperbebeAndroid = { sync() {}, colors() {}, widgets: () => 1, version: () => '0.7.0',
    widgetChildren: () => '{}', share: () => true, shareImage: (png, text) => { window.calls.push([png.length, text]); return true; } };
    if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }`;
  const page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init }));
  await page.goto(APP);
  await page.click('.day [data-action="share-fiche"]');
  const calls = await page.evaluate(() => window.calls);
  assert(calls.length === 1 && calls[0][0] > 20000 && calls[0][1].includes('#f=F1.'), JSON.stringify(calls.map(([n, t]) => [n, t.slice(0, 40)])));
});

await test('La veille au soir : Journée passe à demain, à préparer, et le ciel le dit ; l\'onglet Nuit dit la nuit', async (use) => {
  const page = use(await phone({ at: '2026-10-26T20:30:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  assert((await page.getAttribute('.days [data-value="demain"]', 'aria-selected')) === 'true', 'demain attendu le soir');
  assert(/^Demain, \d+–\d+ h · Sortie de 1 h$/.test(await when(page)), await when(page));
  assert((await page.textContent('.now-when')).replace(/\s/g, ' ').trim().startsWith('Demain à ') && (await page.textContent('.hours-toggle .if-closed')).trim() === 'Détails et aujourd\'hui', await page.textContent('.now-when'));
  // Demain, la bande des heures commence le matin ; un seul créneau marqué idéal.
  assert((await page.textContent('.strip .h-time')) === '7 h', await page.textContent('.strip .h-time'));
  assert((await page.locator('.strip .h-flag', { hasText: /^idéal$/ }).count()) === 1, 'créneau idéal non marqué');
  // Ce soir, la réponse du jour est encore demandée, sous la sortie de demain.
  assert(await page.isVisible('.feedback'), '« C\'était juste ? » absent le soir');
  await shot(page, 'l3-veille-au-soir');
  // Aujourd'hui reste possible, depuis les détails du ciel : les heures du soir, l'heure en cours d'abord.
  await hours(page);
  await page.click('.days [data-value="aujourdhui"]');
  assert((await page.textContent('.strip .h-time')) === '20 h', await page.textContent('.strip .h-time'));
  await nuit(page);
  assert(await page.isVisible('.dress-name:text-is("Gigoteuse")') && (await page.textContent('.dress-hint')).replace(/\s/g, ' ').trim() === '2 TOG', 'la tenue de nuit attendue');
  await page.goto(`${APP}#widget`);
  await page.waitForSelector('.widget-demo');
  assert((await page.textContent('.widget-demo')).includes('Demain, sortie de 8 h à 9 h · 5°'), await page.textContent('.widget-demo'));
});

await test('Rappels : expliqués dans le navigateur, demandés à l\'app Android, transmis au widget iPhone ; avant une sortie, avec l\'app 0.25', async (use) => {
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(`${APP}#reglages`);
  await page.waitForSelector('h2:has-text("Rappels")');
  assert(await page.isVisible('text=Avec le widget') && await page.isVisible('text=15 minutes avant une sortie'), 'rappels non expliqués dans le navigateur');
  await page.context().close();

  const bridge = `window.calls = []; window.reminder = 'off'; window.SuperbebeAndroid = { sync() {}, colors() {}, widgets: () => 1, version: () => '0.8.0',
    widgetChildren: () => '{}', reminderState: () => window.reminder,
    reminder: (on, at) => { window.calls.push([on, at]); window.reminder = on ? 'refuse' : 'off'; return on ? 'demande' : 'off'; } };
    if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }`;
  const android = use(await phone({ init: bridge }));
  await android.goto(`${APP}#reglages`);
  await android.click('[data-action="reminder"][data-value="on"]');
  await android.selectOption('#reminder-at', '21:00');
  const calls = await android.evaluate(() => window.calls);
  assert(JSON.stringify(calls) === '[[true,"20:00"],[true,"21:00"]]', JSON.stringify(calls));
  // App 0.8 : pas de rappel avant une sortie (il vient avec l'app 0.25).
  assert(!(await android.isVisible('[data-action="reminder-before"]')), 'rappel avant une sortie proposé à une app trop ancienne');
  await android.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await android.waitForSelector('text=Notifications refusées');
  await shot(android, 'l3-rappel-android');
  await android.context().close();

  // App 0.25 : les sorties partent vers le widget, le rappel avant une sortie se règle à part.
  const bridge25 = bridge.replace("version: () => '0.8.0',", "version: () => '0.25.0', outings: [], before: [], syncOutings: (j) => window.SuperbebeAndroid.outings.push(j), outingReminder: (on) => { window.SuperbebeAndroid.before.push(on); return on ? 'on' : 'off'; },");
  const android25 = use(await phone({ init: bridge25 }));
  await android25.goto(APP);
  await android25.waitForSelector('.day');
  await android25.goto(`${APP}#reglages`);
  await android25.click('[data-action="reminder-before"][data-value="on"]');
  // Les sorties partent au widget 300 ms après avoir été notées (envois regroupés) : on les attend.
  await android25.waitForFunction(() => window.SuperbebeAndroid.outings.some((j) => j.includes('07:30')), null, { timeout: 3000 }).catch(() => {});
  const sent = await android25.evaluate(() => ({ outings: window.SuperbebeAndroid.outings, before: window.SuperbebeAndroid.before }));
  assert(JSON.stringify(sent.before) === '[true]', JSON.stringify(sent.before));
  assert(sent.outings.some((j) => JSON.parse(j)['2026-10-21']?.[0]?.s === '07:30'), JSON.stringify(sent.outings));
  assert((await android25.getAttribute('[data-action="reminder-before"][data-value="on"]', 'aria-checked')) === 'true', 'rappel avant une sortie non coché');
  await shot(android25, 'l3-rappels-android');
  await android25.context().close();

  const iphone = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await iphone.goto(`${APP}?hote=scriptable#reglages`);
  await iphone.click('[data-action="reminder"][data-value="on"]');
  const src = await iphone.getAttribute('#sb-sync', 'data-sync');
  assert(src.includes('&rappel=20:00&avant=0'), src);
  await iphone.click('[data-action="reminder"][data-value="off"]');
  await iphone.click('[data-action="reminder-before"][data-value="on"]');
  assert((await iphone.getAttribute('#sb-sync', 'data-sync')).includes('&rappel=0&avant=1'), 'rappels non transmis');
});

await test('À la maison et la nuit : chacun sa température, gardée comme une habitude ; le widget Maison ouvre le moment', async (use) => {
  const page = use(await phone({ at: '2026-10-21T10:00:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  assert((await page.textContent('.tabbar')).replace(/[\s\d]+/g, '') === 'JournéeNuitAchats', await page.textContent('.tabbar'));
  // La journée à la maison : une carte repliée de l'onglet Journée, sous la tenue de la sortie (« Sa tenue » tant que
  // rien n'est noté). Dépliée : 21 °C proposé, la tenue pour 20 à 22 °C, en le disant.
  assert(!(await page.locator('.home-fold[open]').count()) && (await page.textContent('.home-fold .fold-value')).trim() === 'Sa tenue', await page.textContent('.home-fold > summary'));
  await maison(page);
  assert((await page.textContent(HOME_TEMP)).startsWith('21,0') && (await page.textContent('#t-dedans ~ .hint')).includes('20 à 22 °C'), await page.textContent('.home-fold'));
  await page.click("text=C'est la température chez vous");
  assert((await page.textContent('.home-fold .fold-value')).trim() === '21,0°', await page.textContent('.home-fold > summary'));
  let names = await page.locator(HOME_WEAR).allTextContents();
  assert(names.join() === 'Body ML,Haut ML,Pantalon,Chaussettes', names.join());
  assert(!(await page.isVisible('text=Gigoteuse')), 'gigoteuse le jour');
  await page.click('summary:has-text("Repères à la maison")');
  assert(await page.isVisible('text=Habillez-le comme vous') && await page.isVisible('text=Santé Manitoba (Canada)'), 'repères absents');
  for (let k = 0; k < 14; k++) await page.click('[aria-label="Monter d\'un demi-degré"]');
  names = await page.locator(HOME_WEAR).allTextContents();
  assert(names.join() === 'Body léger' && await page.isVisible('text=Protéger de la chaleur, hydrater régulièrement'), names.join());
  assert((await page.textContent(HOME_TEMP)).startsWith('28,0') && (await page.textContent('.home-fold .fold-value')).trim() === '28,0°', await page.textContent(HOME_TEMP));
  await shot(page, 'l5-maison');
  // La nuit a son onglet et sa propre température : rien de noté pour la chambre, 19 °C proposé.
  await nuit(page);
  assert((await page.textContent('.hero-big')).startsWith('19,0') && await page.isVisible("text=C'est la température de sa chambre"), await page.textContent('.hero-big'));
  assert(await page.isVisible('.dress-name:text-is("Gigoteuse")') && (await page.textContent('.dress-hint')).replace(/\s/g, ' ').trim() === '2 TOG' && !(await page.locator('#t-dedans').count()), 'tenue de nuit');
  await page.click('[aria-label="Baisser d\'un demi-degré"]');
  // D'un moment à l'autre, chacun retrouve la sienne.
  await maison(page);
  assert((await page.textContent(HOME_TEMP)).startsWith('28,0'), `jour : ${await page.textContent(HOME_TEMP)}`);
  await nuit(page);
  assert((await page.textContent('.hero-big')).startsWith('18,5'), `nuit : ${await page.textContent('.hero-big')}`);
  const h = await stored(page);
  assert(h.children[0].room_day?.value === 28 && h.children[0].room?.value === 18.5, JSON.stringify(h.children[0]));
  // Dehors, plus froid que la pièce : le dessous change aussi, la tenue complète.
  await page.click('.tabbar [data-value="dehors"]');
  assert((await page.textContent('.day')).includes('Tenue complète : le dessous change aussi'), 'tenue complète non dite');
  await page.context().close();
  // Le lendemain, les températures sont gardées, sans rien redemander ; notée il y a plus d'une semaine, elle se confirme d'un toucher.
  const old = Date.parse('2026-10-12T21:00:00+02:00');
  const habits = { ...LEO, room_day: { value: 22, at: Date.parse('2026-10-21T10:00:00+02:00') }, room: { value: 19, at: old } };
  const next = use(await phone({ at: '2026-10-22T20:30:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([habits]))} }` }));
  await next.goto(APP);
  await nuit(next);
  assert((await next.textContent('.hero-big')).startsWith('19,0') && !(await next.isVisible("text=C'est la température de sa chambre")), await next.textContent('.hero'));
  assert((await next.textContent('.room-note')).includes('Notée le 12 oct.'), await next.textContent('.hero'));
  await shot(next, 'l5-nuit');
  await next.click('.room-note button');
  assert(!(await next.isVisible('.room-note')) && (await stored(next)).children[0].room.at > old, 'température non confirmée');
  await maison(next);
  assert((await next.textContent(HOME_TEMP)).startsWith('22,0') && (await next.textContent('.home-fold .fold-value')).trim() === '22,0°' && !(await next.locator('.home-fold .room-note').count()), await next.textContent('.home-fold'));
  await next.context().close();
  // Le widget Maison touché : le jour, Journée avec la carte « À la maison » dépliée et amenée à l'écran ; le soir, l'onglet Nuit.
  const day = use(await phone({ at: '2026-10-21T10:00:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await day.goto(`${APP}?onglet=maison`);
  await day.waitForSelector('.home-fold[open] #t-dedans');
  assert((await day.getAttribute('.tabbar [data-value="dehors"]', 'aria-selected')) === 'true', 'le widget Maison mène à la carte « À la maison » de Journée');
  await day.waitForFunction(() => { const y = document.getElementById('maison').getBoundingClientRect().top; return y >= 0 && y < innerHeight - 200; });
  await shot(day, 'l5-widget-maison');
  await day.context().close();
  const night = use(await phone({ at: '2026-10-21T20:30:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await night.goto(`${APP}?onglet=maison`);
  await night.waitForSelector('text=Pour la nuit');
  assert((await night.getAttribute('.tabbar [data-value="dedans"]', 'aria-selected')) === 'true', 'le widget Maison mène à l\'onglet Nuit le soir');
});

await test('La commune en haut de l\'écran ouvre les réglages sur la commune', async (use) => {
  const page = use(await phone({ at: '2026-10-21T10:00:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(APP);
  await page.click('.hero-place');
  await page.waitForSelector('#reglage-commune');
  const box = await page.locator('#reglage-commune').boundingBox();
  const height = page.viewportSize().height;
  assert(box && box.y >= 0 && box.y + box.height <= height, `commune hors de l'écran : ${JSON.stringify(box)} / ${height}`);
  // Une liste sans libellé (plage horaire) : le toucher à sa place ouvre sa feuille, le choix y est retenu.
  const from = await page.locator('#from').boundingBox();
  await page.mouse.click(from.x + from.width / 2, from.y + from.height / 2);
  await page.waitForSelector('.sheet.open');
  assert((await page.textContent('.sheet-title')) === 'Début de la plage horaire', await page.textContent('.sheet-title'));
  await page.click('.sheet-opt:has-text("de 10 h")');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert((await page.inputValue('#from')) === '10:00' && (await stored(page)).outing_window?.from === '10:00', 'plage horaire non retenue');
});

await test('Pièces au choix : une pièce touchée dit son rôle et propose ses équivalents, pour aujourd\'hui ou toujours', async (use) => {
  const page = use(await phone({ at: '2026-10-21T10:00:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(APP);
  const tile = (item) => page.locator(`.day .dress-btn[data-value="${item}"]`).first();
  // Le gilet chaud : deux équivalents, le gilet (un peu plus léger) et le pull (un peu plus chaud).
  await tile('gilet_chaud').click();
  await page.waitForSelector('.sheet.open');
  await page.waitForTimeout(400);
  assert((await page.textContent('.sheet-title')) === 'Gilet chaud', await page.textContent('.sheet-title'));
  const opts = await page.locator('.piece-opts strong').allTextContents();
  assert(opts.join() === 'Gilet,Pull', opts.join());
  assert((await page.textContent('.piece-opts')).includes('un peu plus de chaleur'), await page.textContent('.piece-opts'));
  await page.screenshot({ path: join(CAPTURES, 'pieces-gilet.png') });
  await page.click('.piece-opts li:has-text("Pull") [data-scope="always"]');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert((await stored(page)).children[0].swaps?.gilet_chaud?.to === 'pull', JSON.stringify((await stored(page)).children[0].swaps));
  assert(await tile('pull').isVisible() && (await page.locator('.day .swapped .swap-mark').count()) >= 1, 'pull choisi non marqué');
  assert((await page.textContent('.day .swap-notes')).includes('Pull plutôt que gilet chaud · toujours'), await page.textContent('.day .swap-notes'));
  await shot(page, 'pieces-pull-choisi');
  // Le pull choisi : revenir au gilet chaud conseillé.
  await tile('pull').click();
  await page.waitForSelector('.sheet.open');
  assert((await page.textContent('.piece-now')).includes('Plutôt que gilet chaud, toujours'), await page.textContent('.piece-now'));
  await page.click('.sheet [data-action="unswap"]');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert(await tile('gilet_chaud').isVisible() && !Object.keys((await stored(page)).children[0].swaps ?? {}).length, 'retour au conseil non fait');
  // Pour aujourd'hui seulement : retenu avec la date du jour.
  await tile('gilet_chaud').click();
  await page.waitForSelector('.sheet.open');
  await page.click('.piece-opts li:has-text("Gilet") >> nth=0 >> [data-scope="day"]');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert((await stored(page)).children[0].swaps?.gilet_chaud?.day === '2026-10-21', JSON.stringify((await stored(page)).children[0].swaps));
  assert((await page.textContent('.day .swap-notes')).includes("aujourd'hui"), await page.textContent('.day .swap-notes'));
  // La combi légère : pas d'équivalent, et pourquoi la veste n'en est pas un ; Échap ferme.
  await tile('combi_legere').click();
  await page.waitForSelector('.sheet.open');
  assert((await page.textContent('.sheet-content .tip')).includes("Pas d'équivalent"), await page.textContent('.sheet-content'));
  assert((await page.textContent('.piece-near')).includes('Veste : même chaleur, mais ne couvre pas les jambes'), await page.textContent('.piece-near'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(CAPTURES, 'pieces-combi.png') });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sheet', { state: 'detached' });
  // Le bonnet : demandé par le ressenti, il ne se remplace pas.
  await tile('bonnet_fin').click();
  await page.waitForSelector('.sheet.open');
  assert((await page.textContent('.sheet-content .tip')).includes('ce que le ressenti demande reste'), await page.textContent('.sheet-content'));
});

await test('Animations : l\'écran arrive en cascade, ce qu\'on touche rebondit, la tenue se repose, les nombres glissent', async (use) => {
  const page = use(await phone({ motion: true, at: '2026-10-27T07:30:00+01:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  const app = (cls) => page.evaluate((c) => document.getElementById('app').classList.contains(c), cls);
  await page.goto(APP);
  await page.waitForSelector('.day');
  assert(await app('anim'), 'écran sans entrée animée');
  assert((await page.evaluate(() => document.getElementById('app').style.getPropertyValue('--t'))).startsWith('-'), 'ciel sans élan (--t)');
  // Une heure touchée dans la bande : elle rebondit, la tenue de la sortie se repose pièce par pièce.
  await hour(page, '[data-value="10:00"]');
  assert(await page.locator('.strip [data-value="10:00"].pop').count() === 1, 'heure touchée sans rebond');
  assert(await page.locator('.day .wear .dress.restyle, .day .tl-step > .dress.restyle').count() >= 1, 'tenue sans nouvelle pose');
  assert(!(await app('anim')), 'tout l\'écran rejoué pour une heure touchée');
  // Un conseil déplié apparaît en douceur.
  const note = page.locator('.notes summary').first();
  if (await note.count()) {
    await note.click();
    // L'événement toggle arrive un peu après le toucher.
    assert(await page.waitForSelector('.notes details.opened', { timeout: 2000 }).then(() => true, () => false), 'conseil déplié sans animation');
  }
  // Intérieur : la pastille de l'onglet s'étire ; la température notée glisse vers le haut.
  await page.click('.tabbar [data-value="dedans"]');
  assert(await app('tabbed') && await app('anim'), 'changement d\'onglet sans animation');
  await page.waitForTimeout(300);
  await page.click('.stepper [data-value="0.5"]');
  assert(await page.locator('.stepper .hero-big.tick-up').count() === 1, 'température sans glissement');
  assert(!(await app('tabbed')), 'pastille rejouée sans changer d\'onglet');
});

await test('Paysage : le ciel à gauche, les onglets à son pied, les cartes à droite, visibles sans défiler', async (use) => {
  const page = use(await phone({ at: '2026-10-21T10:00:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await page.setViewportSize({ width: 915, height: 412 });
  await page.goto(APP);
  await page.waitForSelector('.content .card');
  for (const tab of ['dehors', 'dedans', 'prevoir']) {
    await page.click(`.tabbar [data-value="${tab}"]`);
    await page.waitForTimeout(400);
    const hero = await page.locator('.hero').boundingBox();
    const card = await page.locator('.content > .card').first().boundingBox();
    const bar = await page.locator('.tabbar').boundingBox();
    assert(card.x >= hero.x + hero.width && card.y < 200, `${tab} : carte ${JSON.stringify(card)}, ciel ${JSON.stringify(hero)}`);
    assert(bar.x + bar.width <= hero.x + hero.width + 1 && bar.y + bar.height <= 413, `${tab} : onglets ${JSON.stringify(bar)}`);
    const big = await page.locator('.hero .hero-big').first().boundingBox();
    assert(big && big.y + big.height <= bar.y, `${tab} : réponse du ciel cachée par les onglets ${JSON.stringify(big)}`);
    const ideal = await page.locator('.hero .ideal').count() ? await page.locator('.hero .ideal').boundingBox() : null;
    assert(!ideal || ideal.y + ideal.height <= bar.y, `${tab} : créneau idéal caché par les onglets ${JSON.stringify(ideal)}`);
    await page.screenshot({ path: join(CAPTURES, `paysage-${tab}.png`) });
  }
  // En faisant défiler les cartes, le ciel reste en place.
  await page.click('.tabbar [data-value="dehors"]');
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);
  assert((await page.locator('.hero').boundingBox()).y === 0, 'le ciel défile avec les cartes');
});

await test('Tenues au choix : sans pyjama par défaut la journée (maison et sorties), pyjama la nuit, listes déroulantes', async (use) => {
  const page = use(await phone({ at: '2026-10-21T10:00:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  await maison(page);
  let names = await page.locator(HOME_WEAR).allTextContents();
  assert(names.join() === 'Body ML,Haut ML,Pantalon,Chaussettes', `par défaut : ${names.join()}`);
  const day = await page.locator('select[data-action="day-style"] option').allTextContents();
  assert(day.join(' | ') === 'Avec pyjama : body ML, pyjama | Sans pyjama : body ML, haut ML, pantalon, chaussettes (par défaut)', day.join(' | '));
  await shot(page, 'l6-maison-sans-pyjama');
  await page.selectOption('select[data-action="day-style"]', 'pyjama');
  names = await page.locator(HOME_WEAR).allTextContents();
  assert(names.join() === 'Body ML,Pyjama', `avec pyjama : ${names.join()}`);
  assert((await stored(page)).children[0].day_style === 'pyjama', 'avec pyjama non enregistré');
  // Avec pyjama dedans, dehors aussi : la tenue de la sortie, juste au-dessus, le garde. Ce qu'on ajoute par-dessus est regroupé, « + » sur
  // chaque pièce, sous le titre « À ajouter pour sortir » (qui sert de légende) ; la tenue de la maison gardée vient après, à part.
  const outside = await page.locator(`${WORN} .dress-name`).allTextContents();
  const groups = await page.locator('.day .wear .wear-title').allTextContents();
  assert(groups.map((t) => t.replace(/^\+/, '').trim()).join(' | ') === 'À ajouter pour sortir | À garder : sa tenue de la maison', groups.join(' | '));
  const added = await page.locator('.day .wear-group.add .dress > li').count();
  assert(added >= 1 && (await page.locator('.day .wear-group.add .dress .plus').count()) === added, `${added} pièces à ajouter, sans « + » sur chacune`);
  assert(!(await page.locator('.day .wear-group.keep .plus').count()) && (await page.locator('.day .wear-group.keep .dress-name').allTextContents()).includes('Pyjama'), outside.join());
  assert(outside.includes('Pyjama') && !(await page.textContent('.day')).includes('à ajouter à sa tenue de la maison'), outside.join());
  await page.selectOption('select[data-action="day-style"]', 'sans_pyjama');
  const morning = await page.locator(`${WORN} .dress-name`).allTextContents();
  assert(!morning.some((t) => /Pyjama/.test(t)) && morning.some((t) => /Pantalon/.test(t)), `sortie : ${morning.join(', ')}`);
  // Créneaux de sortie : le meilleur marqué « idéal » dans la bande des heures, les autres « bien ».
  await hours(page);
  assert((await page.locator('.strip .h-flag', { hasText: /^idéal$/ }).count()) === 1, 'créneau idéal non marqué');
  await shot(page, 'l6-creneaux');
  await fold(page);
  // Le mode de sortie : une pastille en tête de la carte de la tenue, celui de l'enfant affiché. La toucher ouvre la
  // feuille de ses choix (trois avant 2 ans) ; un autre change la tenue et reste.
  assert((await page.locator(`${MODE} option`).count()) === 3 && (await page.inputValue(MODE)) === 'poussette' && (await page.textContent('.mode-pick > span')).trim() === 'Poussette', 'trois modes attendus avant 2 ans, la poussette affichée');
  await page.click('.mode-pick');
  await page.waitForSelector('.sheet.open');
  const modes = await page.locator('.sheet-opt .sheet-text').allTextContents();
  assert(modes.join(' | ') === 'Poussette | Porte-bébé | Voiture' && (await page.textContent('.sheet-opt[aria-checked="true"] .sheet-text')) === 'Poussette', modes.join(' | '));
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(CAPTURES, 'l6-feuille-mode.png') });
  await page.click('.sheet-opt:has-text("Porte-bébé")');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert((await page.inputValue(MODE)) === 'porte_bebe' && (await page.textContent('.mode-pick > span')).trim() === 'Porte-bébé' && (await stored(page)).children[0].transport === 'porte_bebe', 'mode non retenu');
  await mode(page, 'poussette');
  assert((await stored(page)).children[0].transport === 'poussette', 'retour à la poussette non retenu');
  // La nuit : 19 °C par défaut (18-20 °C), pyjama sous une 2 TOG ; l'autre gigoteuse dans la liste.
  await nuit(page);
  let tiles = await page.locator('.card:first-of-type .dress-name').allTextContents();
  assert(tiles.join() === 'Body ML,Pyjama,Gigoteuse' && (await page.textContent('.card:first-of-type .dress-hint')).replace(/\s/g, ' ').trim() === '2 TOG', `nuit par défaut : ${tiles.join()}`);
  const night = await page.locator('select[data-action="night-option"] option').allTextContents();
  assert(night.join(' | ') === '2 TOG : body ML + pyjama (par défaut) | 2,5 TOG : body ML | 2,5 TOG : pyjama | 3,5 TOG : pyjama léger' && await page.isVisible('text=Gigoteuse plus légère : une couche de plus dessous'), night.join(' | '));
  // Toucher la liste ouvre la feuille des choix, sans rien changer ; « par défaut » y devient une pastille. Le choix s'y fait.
  await page.click('.alts:has(select[data-action="night-option"])');
  await page.waitForSelector('.sheet.open');
  assert(!(await stored(page)).children[0].night_options?.n20, 'tenue changée au simple toucher');
  const sheet = await page.locator('.sheet-opt .sheet-text').allTextContents();
  assert(sheet.join(' | ') === '2 TOG : body ML + pyjama | 2,5 TOG : body ML | 2,5 TOG : pyjama | 3,5 TOG : pyjama léger', sheet.join(' | '));
  assert((await page.textContent('.sheet-opt[aria-checked="true"] .tag')) === 'par défaut', 'pastille « par défaut » absente');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(CAPTURES, 'l6-feuille-nuit.png') });
  await page.click('.sheet-opt:has-text("2,5 TOG : body ML")');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert((await page.inputValue('select[data-action="night-option"]')) === 'tog-2-5', 'choix de la feuille non retenu');
  tiles = await page.locator('.card:first-of-type .dress-name').allTextContents();
  assert(tiles.join() === 'Body ML,Gigoteuse' && (await page.textContent('.card:first-of-type .dress-hint')).replace(/\s/g, ' ').trim() === '2,5 TOG', `${tiles.join()} · ${await page.textContent('.card:first-of-type .dress-hint')}`);
  await shot(page, 'l6-nuit-choix');
  const h = await stored(page);
  assert(h.children[0].day_style === 'sans_pyjama' && h.children[0].night_options.n20 === 'tog-2-5' && !h.children[1].day_style, JSON.stringify(h.children));
  // Fiche de l'enfant : le réglage « La journée » n'existe qu'avant 2 ans.
  await page.goto(`${APP}#enfant/leo111`);
  assert((await page.getAttribute('[data-action="day-style"][data-value="sans_pyjama"]', 'aria-checked')) === 'true', 'réglage absent de la fiche');
  await page.click('[data-action="day-style"][data-value="pyjama"]');
  assert((await stored(page)).children[0].day_style === 'pyjama', 'retour au pyjama non enregistré');
  await page.goto(`${APP}#enfant/zoe222`);
  await page.waitForSelector('text=Tendance');
  assert(!(await page.isVisible('text=Sans pyjama')), 'choix du pyjama proposé à 2 ans et demi');
});

// Grand froid : la météo de Lyon refroidie de 15 °C (ressenti de −5 ou moins toute la matinée).
const coldForecast = { ...forecast, hourly: { ...forecast.hourly,
  temperature_2m: forecast.hourly.temperature_2m.map((t) => t - 15),
  apparent_temperature: forecast.hourly.apparent_temperature.map((t) => t - 15) } };
await test('Grand froid : les signes du trop froid et les gestes, le chauffage d\'appoint à la maison, RappelConso dans la garde-robe', async (use) => {
  const page = use(await phone({ at: '2026-10-21T08:00:00+02:00', meteo: coldForecast, init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.card.official');
  await page.click('.card.official > summary');
  const official = await page.textContent('.card.official');
  for (const part of ['Grand froid : éviter de sortir', 'ne peuvent pas signaler qu\'ils ont froid', 'grises et indolores', 'de l\'eau tiède sur la zone touchée', '15 ou le 112']) assert(official.includes(part), `repères : manque « ${part} »`);
  await maison(page);
  assert((await page.textContent('.home-fold .tips')).includes('chauffage d\'appoint jamais en continu'), 'maison : chauffage d\'appoint');
  await shot(page, 'grand-froid-journee');
  await page.click('.tabbar [data-value="prevoir"]');
  await page.click('.wardrobe > summary');
  const recalls = page.locator('.wardrobe .recalls a');
  assert(await recalls.getAttribute('href') === 'https://rappel.conso.gouv.fr/categorie/110', 'lien RappelConso');
  await shot(page, 'grand-froid-garde-robe');
});

await test('Achats : quantités conseillées, garde-robe comptée par taille, rythme de lessive', async (use) => {
  const page = use(await phone({ at: '2026-10-21T10:00:00+02:00', init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await page.goto(APP);
  await page.click('.tabbar [data-value="prevoir"]');
  // Rien de noté pour les bodies : ils ne sont pas proposés. Gigoteuse d'hiver : deux conseillées, de 2 à 3,5 TOG.
  assert(!(await page.isVisible('.buy h3:has-text("Bodies")')), 'bodies proposés sans rien de noté');
  const sleepbag = page.locator('.buy', { hasText: 'Gigoteuse d\'hiver' });
  assert((await sleepbag.textContent()).includes('Il en manque 2'), await sleepbag.textContent());
  // Comment la choisir : ce qu'il faut lire sur l'étiquette, ce dont il n'a pas besoin, et des modèles cités sans
  // partenariat, qui s'ouvrent chez leur fabricant.
  await sleepbag.locator('summary:has-text("Comment la choisir")').click();
  const choose = await sleepbag.locator('.choose').textContent();
  assert(/2, 2,5 ou 3,5 TOG, selon sa chambre/.test(choose) && choose.includes('Taille 6-18 mois') && choose.includes('NF EN 16781'), choose);
  assert(/Pas besoin[^]*tour de lit[^]*Plus de 2 pour cette saison[^]*La taille 18-36 mois avant/.test(choose), choose);
  const models = await sleepbag.locator('.model').evaluateAll((as) => as.map((a) => [a.textContent.replace(/\s+/g, ' ').trim(), a.href, a.target, a.rel]));
  assert(models.length >= 2 && models.every(([, href, target, rel]) => href.startsWith('https://') && target === '_blank' && rel === 'noopener'), JSON.stringify(models));
  assert(models.some(([text]) => text.includes('Les Petites Billes')) && models.some(([text]) => text.includes('Bemini')), JSON.stringify(models));
  assert(choose.includes('Sans partenariat : Superbébé ne touche rien') && choose.includes("l'étiquette fait foi"), choose);
  await shot(page, 'l7-achats-choisir');
  // Une 2 TOG achetée, notée depuis la suggestion : elle compte pour l'hiver, il en manque une.
  await page.click('.buy:has-text("Gigoteuse d\'hiver") button:text-is("2 TOG")');
  assert((await page.locator('.buy', { hasText: 'Gigoteuse d\'hiver' }).textContent()).includes('Il en manque 1'), 'gigoteuse 2 TOG non comptée');
  assert((await stored(page)).children[0].inventory.gigoteuse.join() === '6-18m|2', JSON.stringify((await stored(page)).children[0].inventory));
  // Trois bodies 6 mois notés dans la garde-robe : sept conseillés (2 par jour, lessive tous les 3 jours, plus un).
  await page.click('summary:has-text("Ma garde-robe")');
  const bodies = page.locator('.cat', { hasText: 'Bodies' });
  assert(/conseillé\s:\s7/.test(await bodies.textContent()), await bodies.textContent());
  // Gigoteuses par TOG, avec leurs saisons : la 2 TOG notée est là.
  assert((await page.textContent('.cat:has-text("Gigoteuses")')).includes('2 TOG · hiver, mi-saison'), await page.textContent('.cat:has-text("Gigoteuses")'));
  for (let k = 0; k < 3; k++) await page.click('.cat:has-text("Bodies") .step-btn[data-value="1"]');
  const buy = page.locator('.buy', { hasText: 'Bodies' });
  assert((await buy.textContent()).includes('Il en manque 4'), await buy.textContent());
  let h = await stored(page);
  assert(h.children[0].inventory.bodies.join() === '6m,6m,6m', JSON.stringify(h.children[0].inventory));
  // Lessive tous les 2 jours : cinq conseillés ; deux de plus depuis la suggestion, elle disparaît.
  await page.selectOption('select[data-action="wash"]', '2');
  assert((await page.locator('.buy', { hasText: 'Bodies' }).textContent()).includes('Il en manque 2'), 'quantité non recalculée');
  for (let k = 0; k < 2; k++) await page.click('.buy:has-text("Bodies") .step-btn[data-value="1"]');
  assert(!(await page.isVisible('.buy h3:has-text("Bodies")')), 'suggestion gardée alors qu\'il en a assez');
  h = await stored(page);
  assert(h.wash_days === 2 && h.children[0].inventory.bodies.length === 5, JSON.stringify([h.wash_days, h.children[0].inventory]));
  const width = await page.evaluate(() => [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]);
  assert(width[0] === width[1], `page ${width.join(' / ')}`);
  await shot(page, 'l7-achats-quantites');
  // Une chancelière notée : dans la poussette, elle remplace la combinaison, et la combinaison va dans le sac.
  await page.click('.cat:has-text("Chancelière") .step-btn[data-value="1"]');
  await page.click('.tabbar [data-value="dehors"]');
  const outside = await page.textContent('.day');
  assert(outside.includes('Chancelière') && /Combi[^]*s'il sort de la poussette/i.test(outside), outside);
  assert(!(await page.locator(`${WORN} .dress-name`, { hasText: 'Combi' }).count()), 'combinaison gardée avec la chancelière');
  await shot(page, 'l7-chanceliere');
});

// Parcours avec l'API locale (pas sur le site en ligne : l'API du VPS n'y est pas encore branchée).
const local = !process.env.SB_SITE;

if (local) await test('API · famille : un parent partage, l\'autre rejoint, les changements passent dans les deux sens', async (use) => {
  const a = use(await phone({ init: `${withApi} if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await a.goto(`${APP}#reglages`);
  await a.evaluate(() => {
    navigator.share = undefined;
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
  });
  await a.click('text=Partager les profils avec l\'autre parent');
  await a.waitForFunction(() => window.copied);
  const link = (await a.evaluate(() => window.copied)).match(/https?:\S+#famille=[\w-]{43}/)?.[0];
  assert(link, 'lien de famille absent');
  const secret = link.split('#famille=')[1];
  const keys = await familyKeys(secret);
  const onServer = apiServer.db.famille(keys.id);
  assert(onServer, 'famille absente du serveur');
  assert(!Buffer.from(onServer.bloc, 'base64url').includes(Buffer.from('Zoé')) && !onServer.bloc.includes('Zo\\u00e9'), 'prénom lisible sur le serveur');
  await shot(a, 'l4-famille-partagee');

  const b = await phone({ init: withApi });
  b.errors = a.errors;
  await b.goto(link);
  await b.waitForSelector('text=Rejoindre la famille');
  const rows = await b.locator('.group-body .row').allTextContents();
  assert(rows.length === 2 && rows[1].includes('Zoé'), rows.join(' / '));
  await shot(b, 'l4-rejoindre');
  await b.click('[data-action="family-join"]');
  await b.waitForSelector('.kids');
  assert((await stored(b)).children.map((c) => c.id).join() === 'leo111,zoe222', 'enfants différents');
  // Zoé passe en poussette sur le téléphone B…
  await b.goto(`${APP}#enfant/zoe222`);
  await b.click('.modes [data-value="poussette"]');
  await b.waitForFunction(() => JSON.parse(localStorage.getItem('sb.famille'))?.version === 2 && !JSON.parse(localStorage.getItem('sb.famille')).dirty, null, { timeout: 8000 });
  // … et le téléphone A le voit à la réouverture.
  await a.reload();
  await a.waitForFunction(() => JSON.parse(localStorage.getItem('sb.profil')).children[1].transport === 'poussette', null, { timeout: 8000 });
  await b.context().close();
});

if (local) await test('API · fiche du jour à lien court, ouverte par la nounou', async (use) => {
  const page = use(await phone({ at: '2026-10-27T07:30:00+01:00', init: `${withApi} if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.goto(APP);
  await page.waitForSelector('.day');
  await page.evaluate(() => {
    navigator.canShare = () => true;
    navigator.share = async (data) => { window.shared = data.text; };
  });
  await page.click('.day [data-action="share-fiche"]');
  await page.waitForFunction(() => window.shared);
  const text = await page.evaluate(() => window.shared);
  const link = text.match(/http:\S+\/r\/[\w-]+#k=[\w-]+/)?.[0];
  assert(link && link.startsWith(API) && link.length < 90, text.split('\n').at(-1));
  const reader = await page.context().newPage();
  await reader.goto(link);
  await reader.waitForSelector('.dress');
  const body = await reader.textContent('body');
  assert(body.includes('Léo') && body.includes('Vers 11 h') && reader.url().includes('/fiche/?r='), `${reader.url()} ${body.slice(0, 120)}`);
});

if (local) await test('API · rappel du soir par notification Web Push : abonnement, puis rappel calculé par le service worker', async (use) => {
  const fake = `PushManager.prototype.getSubscription = async () => window.fakeSub ?? null;
    PushManager.prototype.subscribe = async () => (window.fakeSub = { endpoint: 'https://fcm.googleapis.com/fcm/send/essai', unsubscribe: async () => true });`;
  const page = use(await phone({ android: true, worker: true, at: '2026-10-26T20:00:00+01:00', init: `${withApi} ${fake} if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE], { outing_window: { from: '08:00', to: '18:00' } }))} }` }));
  await page.context().grantPermissions(['notifications'], { origin: new URL(BASE).origin });
  await page.goto(`${APP}#reglages`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.click('[data-action="reminder"][data-value="on"]');
  await page.waitForFunction(() => document.querySelector('#reminder-at'));
  for (let k = 0; k < 20 && apiServer.db.compte().abonnements === 0; k++) await new Promise((r) => { setTimeout(r, 200); });
  assert(apiServer.db.compte().abonnements === 1, 'abonnement non enregistré');
  // Le serveur envoie une notification vide : le service worker calcule le rappel avec le foyer laissé par l'app.
  for (let k = 0; k < 50 && !(await page.evaluate(async () => Boolean(await (await caches.open('superbebe-donnees')).match('donnees.json')))); k++) {
    await new Promise((r) => { setTimeout(r, 200); });
  }
  const cdp = await page.context().newCDPSession(page);
  const registration = new Promise((resolve) => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    if (registrations[0]) resolve(registrations[0].registrationId);
  }));
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(BASE).origin, registrationId: await registration, data: '' });
  let shown = [];
  for (let k = 0; k < 50 && !shown.length; k++) {
    await new Promise((r) => { setTimeout(r, 200); });
    shown = await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body })));
  }
  assert(shown[0].title === 'Demain, à préparer ce soir' && shown[0].body.startsWith('Léo : ') && shown[0].body.includes('\nZoé : ') && shown[0].body.includes('nuit'), JSON.stringify(shown));
  await page.click('[data-action="reminder"][data-value="off"]');
  for (let k = 0; k < 20 && apiServer.db.compte().abonnements === 1; k++) await new Promise((r) => { setTimeout(r, 200); });
  assert(apiServer.db.compte().abonnements === 0, 'désabonnement non transmis');
});

await test('En voiture : dans le siège comme à la maison, la tenue du dehors en sortant ; sans chauffage ni clim, la tenue du dehors', async (use) => {
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([{ ...LEO, transport: 'voiture' }]))} }` }));
  await page.goto(APP);
  await page.waitForSelector('#t-dehors');
  const card = () => page.textContent('.card.day');
  const heated = await card();
  assert(heated.includes('Dans le siège auto') && heated.includes('En sortant de la voiture') && heated.includes('voiture chauffée'), heated);
  assert(!/Pas de changement/.test(heated), heated);
  await shot(page, 'v1-voiture-chauffee');
  await page.click('[data-action="car-climate"][data-value="non"]');
  const cold = await card();
  assert(!cold.includes('Dans le siège auto') && cold.includes('Voiture sans chauffage ni clim'), cold);
  assert((await stored(page)).children[0].car_climate === false, 'réglage non enregistré');
  await page.click('[data-action="car-climate"][data-value="oui"]');
  assert((await card()).includes('Dans le siège auto'), 'retour à la voiture chauffée');
  assert((await stored(page)).children[0].car_climate === null, 'réglage non remis');
});

// Partir : la recherche de communes répond Annecy quand on la cherche (la météo simulée reste celle de Lyon).
const ANNECY = { nom: 'Annecy', code: '74010', codeDepartement: '74', codesPostaux: ['74000'], centre: { type: 'Point', coordinates: [6.1294, 45.8992] }, population: 130721 };
async function toAnnecy(page) {
  await page.context().route('https://geo.api.gouv.fr/**', (route) => route.fulfill({ json: /annecy/i.test(decodeURIComponent(route.request().url())) ? [ANNECY] : [LYON] }));
}
async function pickAnnecy(page) {
  await page.fill('#dest-q', 'Annecy');
  await page.waitForSelector('#dest-results [data-action="pick-dest"]');
  await page.click('#dest-results [data-action="pick-dest"]');
  await page.waitForSelector('.picked .tag.green');
}
const packText = async (page) => (await page.textContent('main.partir')).replace(/\s+/g, ' ');

await test('Partir : une sortie de 4 h à Annecy en voiture, poussette et porte-bébé ; la liste du sac à cocher, gardée', async (use) => {
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO]))} }` }));
  await toAnnecy(page);
  await page.goto(APP);
  await page.waitForSelector('.go-link');
  assert((await page.textContent('.go-link')).includes('Partir plus loin'), 'entrée sous « À la maison »');
  await page.click('.go-link');
  await page.waitForSelector('#dest-q');
  assert(await page.locator('[data-action="trip-go"][disabled]').count(), 'sans lieu, pas de liste');
  await pickAnnecy(page);
  await page.selectOption('#trip-date', '2026-10-25');
  await page.selectOption('#trip-start', '11:00');
  await page.selectOption('#trip-end', '15:00');
  assert((await page.textContent('.row-sum')).replace(/\s+/g, ' ') === '4 h là-bas', 'durée');
  assert(await page.getAttribute('[data-action="trip-mode"][data-value="poussette"]', 'aria-pressed') === 'true', 'son mode habituel, déjà choisi');
  await page.click('[data-action="trip-mode"][data-value="porte_bebe"]');
  await page.click('[data-action="trip-go"]');
  await page.waitForSelector('.pack-item');
  assert((await page.textContent('.page-head h1')) === 'Annecy', 'la destination en titre');
  assert((await page.textContent('.trip-when')).replace(/\s+/g, ' ').includes('11 h → 15 h'), await page.textContent('.trip-when'));
  let text = await packText(page);
  for (const part of ['Le sac à langer', 'Couches × 3', 'Le matériel', 'Sa tenue du dehors', 'Poussette', 'Habillage pluie', 'Porte-bébé', 'Parapluie', 'Des biberons pour Léo']) {
    assert(text.includes(part), `manque « ${part} »`);
  }
  assert((await page.locator('.pack-q').count()) === 2 && text.includes('autres questions ensuite'), 'deux questions à la fois');
  await page.selectOption('select[data-action="care-bottle"]', '3');
  await page.waitForSelector('[data-value="sac:biberons"]');
  text = await packText(page);
  assert(text.includes('Biberons × 2') && text.includes('Un toutes les 3 h'), 'biberons après la réponse');
  await page.click('[data-action="care"][data-key="tetine"][data-value="oui"]');
  assert((await packText(page)).includes('Tétines × 2'), 'tétines après la réponse');
  assert((await stored(page)).children[0].care.biberon.every_h === 3, 'habitude gardée dans la fiche');
  await page.click('[data-action="pack"][data-value="sac:couches"]');
  assert(await page.getAttribute('[data-action="pack"][data-value="sac:couches"]', 'aria-checked') === 'true', 'case cochée');
  await page.fill('#pack-new', 'Carnet de santé');
  await page.press('#pack-new', 'Enter');
  await page.waitForSelector('.pack-mine');
  await shot(page, 'p1-partir-liste');
  await page.reload();
  await page.waitForSelector('.pack-item');
  assert(await page.getAttribute('[data-action="pack"][data-value="sac:couches"]', 'aria-checked') === 'true', 'case gardée après rechargement');
  assert((await packText(page)).includes('Carnet de santé'), 'vos affaires gardées');
  await page.click('.page-head .back');
  await page.waitForSelector('.go-link.planned');
  const row = (await page.textContent('.go-link.planned')).replace(/\s+/g, ' ');
  assert(row.includes('Annecy, dimanche') && /Reste \d+/.test(row), row);
  await page.goto(`${APP}#enfant/leo111`);
  await page.waitForSelector('#care-biberon');
  assert(await page.inputValue('#care-biberon') === '3', 'les habitudes se changent dans la fiche');
});

await test('Partir : une nuit ailleurs depuis Nuit, deux enfants ; la valise, la gigoteuse de la chambre de là-bas ; modifier, effacer', async (use) => {
  const page = use(await phone({ init: `if (!localStorage.getItem('sb.profil')) { ${seed(household([LEO, ZOE]))} }` }));
  await toAnnecy(page);
  await page.goto(APP);
  await nuit(page);
  await page.waitForSelector('.go-link');
  assert((await page.textContent('.go-link')).includes('Dormir ailleurs'), 'entrée sous la tenue de nuit');
  await page.click('.go-link');
  await page.waitForSelector('#dest-q');
  assert(await page.getAttribute('[data-action="trip-night"][data-value="oui"]', 'aria-checked') === 'true', '« On dort là-bas » déjà choisi');
  await pickAnnecy(page);
  await page.selectOption('#trip-date', '2026-10-24');
  await page.selectOption('#trip-start', '11:00');
  assert(await page.inputValue('#trip-end-date') === '2026-10-25', 'retour le lendemain');
  assert((await page.textContent('.partir-form')).includes('1 nuit sur place'), 'une nuit');
  for (let k = 0; k < 2; k++) await page.click('[data-action="trip-room"][data-value="1"]');
  assert((await page.textContent('.counter-n')).trim() === '21°', 'chambre là-bas');
  assert(await page.getAttribute('[data-action="trip-bed"][data-value="non"]', 'aria-checked') === 'true', 'le lit parapluie par défaut');
  await shot(page, 'p2-partir-nuit-formulaire');
  await page.click('[data-action="trip-go"]');
  await page.waitForSelector('.pack-item');
  const text = await packText(page);
  for (const part of ['La valise', 'TOG', 'Lit parapluie × 2', 'Thermomètre de chambre', 'Chambre à 21°', 'Sur le dos', 'Léo', 'Zoé']) assert(text.includes(part), `manque « ${part} »`);
  assert(/Couches × \d+/.test(text) && /Léo \d+, Zoé \d+/.test(text), 'couches des deux, la part de chacun');
  await shot(page, 'p2-partir-nuit-liste');
  await page.click('.trip-how');
  await page.waitForSelector('#trip-date');
  assert(await page.inputValue('#trip-date') === '2026-10-24', 'modifier : la sortie préremplie');
  await page.click('.page-head .back');
  await page.waitForSelector('[data-action="trip-clear"]');
  await page.click('[data-action="trip-clear"]');
  await page.click('[data-action="trip-clear"]');
  await page.waitForSelector('.tabbar');
  await nuit(page);
  assert((await page.textContent('.go-link')).includes('Dormir ailleurs'), 'sortie effacée : l\'entrée revient');
});

await new Promise((resolve) => apiServer.server.close(resolve));
await browser.close();
server?.kill();
console.log(`\n${failed ? `${failed} parcours en échec` : 'Parcours : tous OK'} (captures : tools/e2e/captures/)`);
process.exit(failed ? 1 : 0);
