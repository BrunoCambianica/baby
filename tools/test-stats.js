// Mesure d'audience : file d'attente avant le chargement de GoatCounter, noms nettoyés, aucune donnée personnelle.
import assert from 'node:assert/strict';

const sent = [];
globalThis.window = { addEventListener() {} };
const m = await import('../app/js/stats.js');

// Avant le chargement du script de comptage : mis en attente, puis envoyés dans l'ordre.
m.event('clic/tab');
m.view('dehors');
assert.equal(sent.length, 0);
window.goatcounter = { count: (x) => sent.push(x) };
m.event('lancement/apk');
assert.deepEqual(sent.map((x) => x.path), ['clic/tab', '/app/dehors', 'lancement/apk']);
assert.equal(sent[0].event, true);
assert.ok(!sent[1].event);

// Un écran n'est compté qu'une fois de suite.
m.view('dehors');
m.view('dedans');
assert.deepEqual(sent.slice(3).map((x) => x.path), ['/app/dedans']);

// Les choix comptés sont ceux d'une liste fermée : jamais une heure, un identifiant ni une action hors liste.
sent.length = 0;
m.click('tab', 'prevoir');
m.click('slot', '14:30');
m.click('kid', 'k-abc123');
m.click('day', '14:30');
assert.deepEqual(sent.map((x) => x.path), ['clic/tab', 'clic/tab/prevoir', 'clic/slot', 'clic/kid', 'clic/day']);

// Noms nettoyés (accents, espaces, majuscules).
sent.length = 0;
m.event('Carte/Été à Paris/ouvre');
assert.deepEqual(sent.map((x) => x.path), ['carte/ete-a-paris/ouvre']);
// Rétention : tranches larges ; erreurs localisées ; résultats et situation en listes fermées ; interrupteur « moi ».
assert.deepEqual([0, 0.5, 1, 3, 5, 20, 90].map(m.usageBucket), ['j0', 'j0', 'j1', 'j2-3', 'j4-7', 'j8-30', 'j30+']);
const listeners = {};
globalThis.window = { ...window, addEventListener: (k, f) => { listeners[k] = f; } };
const ls = {};
globalThis.localStorage = { getItem: (k) => ls[k] ?? null, setItem: (k, v) => { ls[k] = v; }, removeItem: (k) => { delete ls[k]; } };
sent.length = 0;
m.view('nuit');
m.start({ host: null, standalone: true, device: 'android', returning: true, hour: 8, version: '0.32.3', apk: '0.32.0', days: 3, search: '' });
const paths = sent.map((x) => x.path);
for (const p of ['version/app-0-32-3', 'version/apk-0-32-0', 'usage/j2-3', 'visite/retour', 'lancement/icone']) assert.ok(paths.includes(p), p);
sent.length = 0;
listeners.error();
assert.deepEqual(sent.map((x) => x.path), ['erreur/js', 'erreur/js/nuit']);
for (let k = 0; k < 10; k++) listeners.error();
assert.equal(sent.length, 10); // cinq erreurs au plus, deux événements chacune
sent.length = 0;
m.result('notifications', 'refuse');
m.result('notifications', 'pas-prevu');
m.sky('froid');
m.sky('froid');
m.sky('Marie 14:30');
assert.deepEqual(sent.map((x) => x.path), ['resultat/notifications/refuse', 'ciel/froid']);
m.start({ host: null, standalone: false, device: 'ios', returning: false, hour: 9, search: '?moi=1' });
assert.equal(ls.skipgc, 't');
sent.length = 0;
m.event('clic/tab');
assert.equal(sent.length, 0);
m.start({ host: null, standalone: false, device: 'ios', returning: false, hour: 9, search: '?moi=0' });
assert.equal(ls.skipgc, undefined);
// L'interrupteur de Réglages coupe puis remet la mesure.
m.setMuted(true);
assert.equal(m.isMuted(), true);
assert.equal(ls.skipgc, 't');
m.setMuted(false);
assert.equal(m.isMuted(), false);
assert.equal(ls.skipgc, undefined);
console.log("✓ Mesure d'audience : file d'attente, écrans uniques, choix en liste fermée, noms nettoyés, rétention, erreurs, résultats, interrupteur « moi »");
