// Mesure d'audience sans cookie (GoatCounter) : des compteurs anonymes de ce qu'on touche et des écrans visités.
// Jamais de donnée personnelle : seulement des noms d'écran et d'action, et les choix d'une liste fermée
// (onglet, jour, transport…), jamais la commune, le prénom, l'âge ni une heure. Sans GoatCounter (hors ligne, bloqueur,
// localhost), tout est ignoré sans bruit.
const queue = [];
let lastView = '';
// Les visites du développeur ne comptent pas : « ?moi=1 » coupe la mesure sur cet appareil, « ?moi=0 » la remet.
// (le drapeau skipgc est celui que GoatCounter lui-même respecte ; il ne quitte jamais l'appareil).
let muted = false;
function readMute(search) {
  try {
    const flag = new URLSearchParams(search).get('moi');
    if (flag === '1') localStorage.setItem('skipgc', 't');
    if (flag === '0') localStorage.removeItem('skipgc');
    return localStorage.getItem('skipgc') === 't';
  } catch {
    return false;
  }
}

const clean = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9/_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

function send(item) {
  try {
    window.goatcounter.count(item);
  } catch {}
}

function flush() {
  if (!window.goatcounter?.count) return false;
  while (queue.length) send(queue.shift());
  return true;
}

// Le script de comptage se charge en différé : les mesures attendent qu'il soit prêt (une minute au plus, ensuite abandon).
let waiting = false;
function enqueue(item) {
  if (muted) return;
  queue.push(item);
  if (queue.length > 50) queue.shift();
  if (flush()) return;
  if (waiting) return;
  waiting = true;
  let tries = 0;
  const timer = setInterval(() => {
    if (flush() || ++tries > 60) {
      clearInterval(timer);
      waiting = false;
      queue.length = 0;
    }
  }, 1000);
}

// Un événement (un toucher, un choix, un incident) : il apparaît sous « Événements » dans GoatCounter.
export function event(name) {
  const path = clean(name);
  if (path) enqueue({ path, title: path, event: true });
}

// Un écran vu (l'app est une page unique : sans cela, GoatCounter ne verrait que son ouverture).
export function view(name) {
  const path = clean(name);
  if (!path || path === lastView) return;
  lastView = path;
  enqueue({ path: `/app/${path}`, title: path });
}

// Les actions dont le choix (data-value) vaut d'être compté : listes fermées, jamais un identifiant ni une heure.
const WITH_VALUE = new Set(['tab', 'day', 'inside', 'transport', 'pref', 'car-climate', 'day-style', 'night-option', 'outfit-view',
  'reminder', 'reminder-before', 'duration', 'room', 'wash', 'feedback', 'feedback-tendance', 'draft-transport', 'platform', 'bedtime']);

export function click(action, value) {
  event(`clic/${action}`);
  if (value && WITH_VALUE.has(action) && /^[a-z0-9_-]{1,24}$/i.test(value)) event(`clic/${action}/${value}`);
}

export const isMuted = () => muted;
// L'interrupteur de Réglages : « Compter mes visites » Non coupe la mesure sur cet appareil (même drapeau que ?moi=1).
export function setMuted(on) {
  muted = Boolean(on);
  try {
    if (muted) localStorage.setItem('skipgc', 't');
    else localStorage.removeItem('skipgc');
  } catch {}
  if (muted) queue.length = 0;
}

// Depuis combien de temps l'app est utilisée : une tranche large, jamais une date (rétention sans identifier personne).
export function usageBucket(days) {
  if (!(days >= 0)) return 'j0';
  if (days < 1) return 'j0';
  if (days < 2) return 'j1';
  if (days < 4) return 'j2-3';
  if (days < 8) return 'j4-7';
  if (days < 31) return 'j8-30';
  return 'j30+';
}

// Au lancement : comment l'app est ouverte, depuis quand, à quelle heure, quelle version ; et ce qui tourne mal.
export function start({ host, standalone, device, returning, hour, version, apk, days, search }) {
  muted = readMute(search ?? '');
  if (muted) return;
  event(`lancement/${host === 'android' ? 'apk' : host === 'scriptable' ? 'widget-iphone' : standalone ? 'icone' : 'navigateur'}`);
  event(`lancement/${device}`);
  event(`visite/${returning ? 'retour' : 'nouveau'}`);
  event(`heure/${String(hour).padStart(2, '0')}h`);
  if (version) event(`version/app-${version}`);
  if (apk) event(`version/apk-${apk}`);
  if (days !== undefined) event(`usage/${usageBucket(days)}`);
  // Les erreurs disent sur quel écran elles surviennent ; au plus cinq par ouverture, pour ne pas inonder les compteurs.
  let errors = 0;
  const fail = (kind) => {
    if (++errors > 5) return;
    event(`erreur/${kind}`);
    if (lastView) event(`erreur/${kind}/${lastView}`);
  };
  window.addEventListener('error', () => fail('js'));
  window.addEventListener('unhandledrejection', () => fail('promesse'));
}

// Un résultat (et pas seulement un toucher) : autorisation accordée ou refusée, installation, famille, commune…
// `outcome` est tiré d'une liste fermée.
const OUTCOMES = new Set(['accorde', 'refuse', 'indisponible', 'accepte', 'ignore', 'cree', 'rejointe', 'choisie', 'partagee']);
export function result(name, outcome) {
  if (OUTCOMES.has(outcome)) event(`resultat/${name}/${outcome}`);
}

// La situation du jour (la tranche de ressenti du moteur, liste fermée) : une fois par ouverture et par tranche.
const seenSky = new Set();
export function sky(band) {
  if (!/^[a-z0-9_-]{1,24}$/i.test(String(band ?? '')) || seenSky.has(band)) return;
  seenSky.add(band);
  event(`ciel/${band}`);
}
