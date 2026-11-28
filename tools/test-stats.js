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
console.log("✓ Mesure d'audience : file d'attente, écrans uniques, choix en liste fermée, noms nettoyés");
