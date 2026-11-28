// Mesure d'audience sans cookie (GoatCounter) : des compteurs anonymes de ce qu'on touche et des écrans visités.
// Jamais de donnée personnelle : seulement des noms d'écran et d'action, et les choix d'une liste fermée
// (onglet, jour, transport…), jamais la commune, le prénom, l'âge ni une heure. Sans GoatCounter (hors ligne, bloqueur,
// localhost), tout est ignoré sans bruit.
const queue = [];
let lastView = '';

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

// Au lancement : comment l'app est ouverte, depuis quand, à quelle heure ; et ce qui tourne mal.
export function start({ host, standalone, device, returning, hour }) {
  event(`lancement/${host === 'android' ? 'apk' : host === 'scriptable' ? 'widget-iphone' : standalone ? 'icone' : 'navigateur'}`);
  event(`lancement/${device}`);
  event(`visite/${returning ? 'retour' : 'nouveau'}`);
  event(`heure/${String(hour).padStart(2, '0')}h`);
  window.addEventListener('error', () => event('erreur/js'));
  window.addEventListener('unhandledrejection', () => event('erreur/promesse'));
}
