// Captures d'écran pour la fiche Play Store : 1080 × 1920 (9:16), à partir du site servi en local,
// météo simulée (tools/fixtures), heure figée. Usage : node captures-play.js   (sortie : captures/play/)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { readJSON, ROOT } from '../load-rules.js';

const PORT = 8000 + Math.floor(Math.random() * 900);
const APP = `http://localhost:${PORT}/baby/app/`;
const OUT = join(ROOT, 'tools', 'e2e', 'captures', 'play');
const FIX = join(ROOT, 'tools', 'fixtures');
const forecast = readJSON(join(FIX, 'forecast-lyon-2026-10-21.json'));
const archives = [2025, 2024, 2023].map((y) => readJSON(join(FIX, `archive-lyon-${y}.json`)));
const LYON = { nom: 'Lyon', code: '69123', codeDepartement: '69', codesPostaux: ['69001'], centre: { type: 'Point', coordinates: [4.8351, 45.758] }, population: 520774 };
const LIBS = join(homedir(), '.local', 'share', 'superbebe', 'libs', 'usr', 'lib', 'x86_64-linux-gnu');
const env = existsSync(LIBS) ? { ...process.env, LD_LIBRARY_PATH: `${LIBS}:${process.env.LD_LIBRARY_PATH ?? ''}` } : process.env;
mkdirSync(OUT, { recursive: true });
const server = spawn(process.execPath, [join(ROOT, 'tools', 'serve.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
await new Promise((r) => server.stdout.once('data', r));
const browser = await chromium.launch({ channel: 'chromium', env });

const household = (children) => ({
  v: 2, commune: { nom: 'Lyon', code: '69123', dep: '69', cp: '69001', lat: 45.758, lon: 4.8351 },
  outing_window: { from: '09:00', to: '18:00' }, outing_duration_h: 1, outfit_view: 'dessins',
  children, created: 1, updated: Date.parse('2026-10-20T10:00:00+02:00'),
});
const LEO = { id: 'leo111', name: 'Léo', birth: '2026-05', transport: 'poussette', outfit_offset: 0, inventory: {}, room: null };
const ZOE = { id: 'zoe222', name: 'Zoé', birth: '2024-03', transport: 'a_pied', outfit_offset: 0, inventory: {}, room: null };

async function phone(at, children, vp = { width: 360, height: 640 }, dsf = 3) {
  const context = await browser.newContext({
    viewport: vp, deviceScaleFactor: dsf, locale: 'fr-FR', timezoneId: 'Europe/Paris',
    reducedMotion: 'reduce', serviceWorkers: 'block', isMobile: true, hasTouch: true,
  });
  await context.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: forecast }));
  let y = 0;
  await context.route('https://archive-api.open-meteo.com/**', (r) => r.fulfill({ json: archives[y++ % 3] }));
  await context.route('https://geo.api.gouv.fr/**', (r) => r.fulfill({ json: [LYON] }));
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(at));
  const h = JSON.stringify(JSON.stringify(household(children)));
  await page.addInitScript(`if (!localStorage.getItem('sb.profil')) localStorage.setItem('sb.profil', ${h});`);
  return page;
}
const snap = async (page, name) => { await page.waitForTimeout(400); await page.screenshot({ path: join(OUT, `${name}.png`) }); console.log('✓', name); };

try {
  let p = await phone('2026-10-21T07:30:00+02:00', [LEO]);
  await p.goto(APP); await p.waitForSelector('.hero-big');
  await snap(p, '1-exterieur');
  await p.click('.strip [data-value="12:00"]');
  await snap(p, '2-creneau-pluie');
  await p.click('.tabbar [data-value="dedans"]');
  await p.click('.days [data-value="jour"]');
  await snap(p, '3-interieur-jour');
  await p.click('.days [data-value="nuit"]');
  await snap(p, '4-interieur-nuit');
  await p.goto(`${APP}#reglages`);
  await snap(p, '6-reglages');
  await p.context().close();

  // Pliables : déplié 1:1 (840 × 840 @2 = 1680²), déplié 4:3 (1024 × 768 @2), écran externe 10:16 (480 × 768 @2 = 960 × 1536), 3:4.
  const folds = [['f1-deplie-1x1', { width: 840, height: 840 }], ['f2-deplie-4x3', { width: 1024, height: 768 }], ['f3-externe-10x16', { width: 480, height: 768 }], ['f4-tablette-3x4', { width: 768, height: 1024 }]];
  for (const [name, vp] of folds) {
    const f = await phone('2026-10-21T07:30:00+02:00', [LEO], vp, 2);
    await f.goto(APP); await f.waitForSelector('.hero-big');
    await snap(f, name);
    await f.context().close();
  }

  p = await phone('2026-10-21T07:30:00+02:00', [LEO, ZOE]);
  await p.goto(APP); await p.waitForSelector('.kids');
  await p.click('.kids >> text=Zoé');
  await snap(p, '5-deux-enfants');
  await p.context().close();

  // Tablettes, ordinateur, XR : les 4 mêmes écrans (extérieur, créneau sous la pluie, intérieur jour, intérieur nuit).
  const sets = [
    ['t7', { width: 540, height: 960 }, 2],      // tablette 7 pouces, 9:16 : 1080 × 1920
    ['t10', { width: 720, height: 1280 }, 2],    // tablette 10 pouces, 9:16 : 1440 × 2560
    ['bureau', { width: 1280, height: 720 }, 2], // ordinateur, 16:9 : 2560 × 1440
    ['xr', { width: 1280, height: 720 }, 2],     // Android XR, 16:9 : 2560 × 1440
  ];
  for (const [prefix, vp, dsf] of sets) {
    const t = await phone('2026-10-21T07:30:00+02:00', [LEO], vp, dsf);
    await t.goto(APP); await t.waitForSelector('.hero-big');
    await snap(t, `${prefix}-1-exterieur`);
    await t.click('.strip [data-value="12:00"]');
    await snap(t, `${prefix}-2-creneau-pluie`);
    await t.click('.tabbar [data-value="dedans"]');
    await t.click('.days [data-value="jour"]');
    await snap(t, `${prefix}-3-interieur-jour`);
    await t.click('.days [data-value="nuit"]');
    await snap(t, `${prefix}-4-interieur-nuit`);
    await t.context().close();
  }
} finally {
  await browser.close();
  server.kill();
}
