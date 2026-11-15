// Dessins des objets de la liste « Partir » (couches, biberon, tétine, lit parapluie…), propres à l'app : les widgets
// ne les montrent pas, ils restent hors d'engine/drawings.js. Même grille de 24 × 24 et même règle que les vêtements :
// les formes fermées prennent l'aplat de leur famille (illus.js, FAMILIES), le reste le trait. `family` : la teinte ;
// `drawing` : un dessin de vêtement du moteur repris tel quel.
export const OBJECTS = {
  couches: { family: 'dessous', drawing: 'couche' },
  rechange: { family: 'dessous', drawing: 'body_ml' },
  lingettes: { family: 'dessous', parts: [
    { d: 'M10.2 9.8 Q10.8 4.2 12 3.6 Q13.2 4.2 13.8 9.8 Z' },
    { d: 'M3.6 9 Q3.6 7 5.6 7 L18.4 7 Q20.4 7 20.4 9 L20.4 18.6 Q20.4 20.6 18.4 20.6 L5.6 20.6 Q3.6 20.6 3.6 18.6 Z' },
    { d: 'M8 11.6 Q8 10 9.6 10 L14.4 10 Q16 10 16 11.6 Q16 13.2 14.4 13.2 L9.6 13.2 Q8 13.2 8 11.6 Z' },
  ] },
  tapis_langer: { family: 'dessous', parts: [
    { d: 'M3.4 8.2 Q3.4 6.2 5.4 6.2 L18.6 6.2 Q20.6 6.2 20.6 8.2 L20.6 17 Q20.6 19 18.6 19 L5.4 19 Q3.4 19 3.4 17 Z' },
    { d: 'M12 6.2 L12 19' }, { d: 'M6.2 9.4 L9.4 9.4' }, { d: 'M14.6 9.4 L17.8 9.4' },
    { d: 'M9.6 19 L9.6 21.2 L14.4 21.2 L14.4 19' },
  ] },
  creme_change: { family: 'dessous', parts: [
    { d: 'M8 3.4 L16 3.4 L15 15.4 L13.8 15.4 L13.8 17.6 L14.6 17.6 L14.6 20.6 L9.4 20.6 L9.4 17.6 L10.2 17.6 L10.2 15.4 L9 15.4 Z' },
    { d: 'M10.2 8.6 L13.8 8.6' },
  ] },
  sac_linge: { family: 'dessous', parts: [
    { d: 'M7 9.4 Q4.8 12.2 4.8 15.6 Q4.8 21 12 21 Q19.2 21 19.2 15.6 Q19.2 12.2 17 9.4 Z' },
    { d: 'M7 9.4 L9 7 L15 7 L17 9.4' },
    { d: 'M10.4 7 Q9.6 4.2 7.6 4.4' }, { d: 'M13.6 7 Q14.4 4.2 16.4 4.4' },
  ] },
  toilette: { family: 'pluie', parts: [
    { d: 'M7.4 10 Q7.4 8 9.4 8 L14.6 8 Q16.6 8 16.6 10 L16.6 19.4 Q16.6 21.4 14.6 21.4 L9.4 21.4 Q7.4 21.4 7.4 19.4 Z' },
    { d: 'M10.6 8 L10.6 5.6 L13.4 5.6 L13.4 8' }, { d: 'M12 5.6 L12 3.4 L15.8 3.4' },
    { d: 'M9.8 13.6 Q12 14.8 14.2 13.6' },
  ] },
  // Les repas : blanc de lait, trait gris chaud.
  biberons: { family: 'lait', parts: [
    { d: 'M10.6 5.4 Q10.6 2.4 12 2.4 Q13.4 2.4 13.4 5.4 Z' },
    { d: 'M8.6 5.4 L15.4 5.4 L15.4 8 L8.6 8 Z' },
    { d: 'M9.2 8 L14.8 8 Q16.4 9.8 16.4 12.2 L16.4 19.2 Q16.4 21.4 14.2 21.4 L9.8 21.4 Q7.6 21.4 7.6 19.2 L7.6 12.2 Q7.6 9.8 9.2 8 Z' },
    { d: 'M7.6 13.4 L10 13.4' }, { d: 'M7.6 16.2 L10 16.2' }, { d: 'M7.6 19 L10 19' },
  ] },
  lait: { family: 'lait', parts: [
    { d: 'M6.4 8 L17.6 8 L17.6 19.4 Q17.6 21.4 15.6 21.4 L8.4 21.4 Q6.4 21.4 6.4 19.4 Z' },
    { d: 'M5.6 5 Q5.6 3.6 7 3.6 L17 3.6 Q18.4 3.6 18.4 5 L18.4 8 L5.6 8 Z' },
    { d: 'M9.4 13.2 L14.6 13.2' }, { d: 'M9.4 16.2 L14.6 16.2' },
  ] },
  repas: { family: 'lait', parts: [
    { d: 'M5.6 6.4 L14.4 6.4 L14.4 9 L5.6 9 Z' },
    { d: 'M6 9 L14 9 Q15.4 10.6 15.4 13 L15.4 18.6 Q15.4 20.8 13.2 20.8 L6.8 20.8 Q4.6 20.8 4.6 18.6 L4.6 13 Q4.6 10.6 6 9 Z' },
    { d: 'M7.4 14.2 L12.6 14.2' },
    { d: 'M19 3.2 Q20.8 3.2 20.8 5.8 Q20.8 8.4 19 8.4 Q17.2 8.4 17.2 5.8 Q17.2 3.2 19 3.2 Z' }, { d: 'M19 8.4 L19 20.8' },
  ] },
  cuillere: { family: 'lait', parts: [
    { d: 'M12 2.8 Q15 2.8 15 7 Q15 11 12 11 Q9 11 9 7 Q9 2.8 12 2.8 Z' },
    { d: 'M12 11 L12 21.2' },
  ] },
  bavoir: { family: 'lait', parts: [
    { d: 'M8.2 3.6 Q8.2 7.6 12 7.6 Q15.8 7.6 15.8 3.6 L18.2 4.4 Q20.4 6 20 11.4 Q19.4 20.4 12 20.4 Q4.6 20.4 4 11.4 Q3.6 6 5.8 4.4 Z' },
    { d: 'M7.6 15 Q12 17.6 16.4 15' },
  ] },
  gouter: { family: 'lait', parts: [
    { d: 'M4 10 Q4 8.4 5.6 8.4 L18.4 8.4 Q20 8.4 20 10 L20 17.4 Q20 19 18.4 19 L5.6 19 Q4 19 4 17.4 Z' },
    { c: [8.4, 12.4, 0.7], fill: true }, { c: [12, 15, 0.7], fill: true }, { c: [15.6, 12.4, 0.7], fill: true },
  ] },
  gourde: { family: 'lait', parts: [
    { d: 'M10 2.8 L14 2.8 L14 5.4 L10 5.4 Z' },
    { d: 'M8.6 7 Q8.6 5.4 10.2 5.4 L13.8 5.4 Q15.4 5.4 15.4 7 L16.4 19 Q16.4 21.2 14.2 21.2 L9.8 21.2 Q7.6 21.2 7.6 19 Z' },
    { d: 'M8.2 12 L15.8 12' },
  ] },
  // Le sommeil : lavande, comme la gigoteuse.
  tetine: { family: 'nuit', parts: [
    { d: 'M10.4 8 Q10.4 3 12 3 Q13.6 3 13.6 8 Z' },
    { d: 'M12 14.2 C14.2 14.2 15.6 15.6 15.6 17.6 C15.6 19.6 14.2 21 12 21 C9.8 21 8.4 19.6 8.4 17.6 C8.4 15.6 9.8 14.2 12 14.2' },
    { d: 'M4 11 Q4 7.8 8 8 L16 8 Q20 7.8 20 11 Q20 14.2 16 14 L8 14 Q4 14.2 4 11 Z' },
    { c: [7.8, 11, 0.9], fill: true }, { c: [16.2, 11, 0.9], fill: true },
  ] },
  doudou: { family: 'nuit', parts: [
    { d: 'M8.8 9.6 Q6.2 4.8 7.4 2.8 Q9.6 2.4 10.6 8.6 Z' },
    { d: 'M15.2 9.6 Q17.8 4.8 16.6 2.8 Q14.4 2.4 13.4 8.6 Z' },
    { c: [12, 12.4, 4.6] },
    { c: [10.4, 11.8, 0.6], fill: true }, { c: [13.6, 11.8, 0.6], fill: true },
    { d: 'M4.6 16.6 Q12 13.8 19.4 16.6 L20.8 21 Q12 19.2 3.2 21 Z' },
  ] },
  gigoteuse: { family: 'nuit', drawing: 'gigoteuse' },
  // Lit parapluie : le cadre aux coins ronds, la fenêtre en filet, les pieds à roulettes.
  lit_parapluie: { family: 'nuit', parts: [
    { d: 'M3.4 8 Q3.4 6.6 4.8 6.6 L19.2 6.6 Q20.6 6.6 20.6 8 L20.6 17.2 Q20.6 18.6 19.2 18.6 L4.8 18.6 Q3.4 18.6 3.4 17.2 Z' },
    { d: 'M6.2 9.4 L17.8 9.4 L17.8 15.8 L6.2 15.8 L6.2 9.4' },
    { d: 'M9.1 9.4 L9.1 15.8' }, { d: 'M12 9.4 L12 15.8' }, { d: 'M14.9 9.4 L14.9 15.8' },
    { d: 'M5.4 18.6 L5.4 20.2' }, { d: 'M18.6 18.6 L18.6 20.2' },
    { c: [5.4, 21, 0.9], fill: true }, { c: [18.6, 21, 0.9], fill: true },
  ] },
  babyphone: { family: 'nuit', parts: [
    { d: 'M7.4 7.6 Q7.4 5.6 9.4 5.6 L14.6 5.6 Q16.6 5.6 16.6 7.6 L16.6 19.4 Q16.6 21.4 14.6 21.4 L9.4 21.4 Q7.4 21.4 7.4 19.4 Z' },
    { d: 'M14.6 5.6 L14.6 2.4' },
    { c: [10.4, 10, 0.6], fill: true }, { c: [12, 10, 0.6], fill: true }, { c: [13.6, 10, 0.6], fill: true },
    { c: [10.4, 11.8, 0.6], fill: true }, { c: [12, 11.8, 0.6], fill: true }, { c: [13.6, 11.8, 0.6], fill: true },
    { d: 'M10 16.6 L14 16.6' },
  ] },
  thermometre: { family: 'nuit', parts: [
    { d: 'M10 4.6 Q10 2.6 12 2.6 Q14 2.6 14 4.6 L14 13.6 Q16.2 15 16.2 17.4 Q16.2 21.4 12 21.4 Q7.8 21.4 7.8 17.4 Q7.8 15 10 13.6 Z' },
    { c: [12, 17.4, 2], fill: true }, { d: 'M12 15.4 L12 7.4' },
    { d: 'M14 6.6 L15.6 6.6' }, { d: 'M14 9.2 L15.6 9.2' }, { d: 'M14 11.8 L15.6 11.8' },
  ] },
  // Le matériel : gris-bleu, comme les vêtements du dehors.
  tenue_dehors: { family: 'dehors', drawing: 'combi_chaude' },
  poussette: { family: 'dehors', parts: [
    { d: 'M4 10.6 L20 10.6 C20 14.4 17.6 16.6 14 16.6 L10 16.6 C6.4 16.6 4 14.4 4 10.6 Z' },
    { d: 'M4.4 10.6 C4.4 6.2 7.6 3.6 12 3.6 L12 10.6' },
    { d: 'M20 10.6 L20.8 5.6 L22 5.6' },
    { c: [7.6, 19.4, 1.6] }, { c: [16.4, 19.4, 1.6] },
  ] },
  porte_bebe: { family: 'dehors', parts: [
    { c: [12, 5.8, 3] },
    { d: 'M9.4 19.6 L8.4 22' }, { d: 'M14.6 19.6 L15.6 22' },
    { d: 'M6.6 10 Q6.6 8.6 8 8.8 L16 8.8 Q17.4 8.6 17.4 10 L16.9 16 Q16.5 19.8 12 19.8 Q7.5 19.8 7.1 16 Z' },
    { d: 'M7 9.6 L4.8 2.8' }, { d: 'M17 9.6 L19.2 2.8' },
    { d: 'M2.6 15.4 L7 15.4' }, { d: 'M17 15.4 L21.4 15.4' },
  ] },
};
