// Partir : préparer une sortie loin de chez soi, ou une nuit ailleurs (écran #partir). Deux temps : où, quand et
// comment (la grammaire des Réglages, un seul bouton), puis la liste de ce qu'on emporte, à cocher en faisant le sac,
// sous le ciel de là-bas. La liste vient d'engine/sac.js ; main.js la calcule avec la météo de la destination.
// Entrées : une ligne sous « À la maison » (Journée) et sous la tenue de nuit (Nuit, « On dort là-bas » déjà choisi).
import { addDays, ageMonths, hourFr, render, toMin } from '../../engine/engine.js';
import { bagReason } from './fiche.js';
import { esc } from './format.js';
import { icon, weatherIcon, weatherWord } from './icons.js';
import { packDrawing, skyArt } from './illus.js';

const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const chev = (size = 18) => `<span class="chev">${icon('chevronRight', { size })}</span>`;
// La valise (Tabler « luggage », MIT), propre à cet écran et à ses entrées.
const LUGGAGE = '<path d="M6 8a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2z"/><path d="M9 6v-1a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v1"/><path d="M6 10h12"/><path d="M6 16h12"/><path d="M9 20v1"/><path d="M15 20v1"/>';
const luggage = (size = 20) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LUGGAGE}</svg>`;
const nbsp = (s) => s.replace(/(\d) h\b/g, '$1 h');
const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const atNoon = (iso) => new Date(`${iso}T12:00:00Z`);

// « aujourd'hui », « demain », « samedi » ; `short` : « Sam. 22 nov. » au-delà de demain (les listes de dates).
export function dayWord(date, today, { short = false } = {}) {
  if (date === today) return "aujourd'hui";
  if (date === addDays(today, 1)) return 'demain';
  return short ? capitalize(shortDate.format(atNoon(date)).replace(/\.(?= )/, '.')) : weekday.format(atNoon(date));
}
// Un intervalle en heures (3, 2.5) dit comme une durée : « 3 h », « 2 h 30 ».
export const hoursText = (h) => (Number.isInteger(h) ? `${h} h` : `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}`);
// Les demi-heures d'une plage, en « HH:MM ».
const halfHours = (from, to) => Array.from({ length: Math.max(0, (to - from) / 30 + 1) }, (_, k) => {
  const m = from + k * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});

// ——— Les entrées ———
// Une ligne de la même famille que « À la maison » : sans sortie préparée, ce que l'écran propose ; avec une sortie à
// venir ou en cours, où et quand, et ce qu'il reste à prendre.
export function tripRow(state, kind) {
  const info = state.tripInfo;
  if (info) {
    const value = info.left ? `Reste ${info.left}` : 'Tout y est';
    return `<a class="card go-link planned" href="#partir" aria-label="${esc(`${info.label} : ${value}`)}">${luggage()}<span class="go-text">${esc(info.label)}</span><span class="fold-value">${esc(value)}</span>${chev()}</a>`;
  }
  const [title, value, href] = kind === 'nuit' ? ['Dormir ailleurs', 'La valise', '#partir/nuit'] : ['Partir plus loin', 'Préparer le sac', '#partir'];
  return `<a class="card go-link" href="${href}">${luggage()}<span class="go-text">${title}</span><span class="fold-value">${value}</span>${chev()}</a>`;
}

// ——— Où, quand, comment ———
const option = (value, label, current) => `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`;
const MODE_LABELS = [['poussette', 'Poussette', 'stroller'], ['porte_bebe', 'Porte-bébé', 'carrier'], ['a_pied', 'À pied', 'walk']];

export function viewPartirForm(state) {
  const d = state.draft;
  const S = state.bundle.rules.sac;
  const today = state.today;
  const kids = state.household.children;
  const home = state.household.commune;
  const dates = Array.from({ length: S.days_ahead + 1 }, (_, k) => addDays(today, k));
  const starts = halfHours(6 * 60, 21 * 60);
  const sameDayEnds = halfHours(toMin(d.start) + 30, 23 * 60 + 30);
  const nightDates = Array.from({ length: S.max_nights }, (_, k) => addDays(d.date, k + 1));
  const nightEnds = halfHours(7 * 60, 21 * 60);
  const nights = d.night ? Math.round((Date.parse(`${d.end_date}T00:00:00Z`) - Date.parse(`${d.date}T00:00:00Z`)) / 86400000) : 0;
  const hours = d.night ? null : (toMin(d.end) - toMin(d.start)) / 60;
  const walkers = kids.some((c) => ageMonths(c.birth, today) >= state.bundle.rules.outfit.transport.a_pied.min_age_m);
  const modes = MODE_LABELS.filter(([v]) => v !== 'a_pied' || walkers);
  const dest = d.dest;
  const chosen = dest
    ? `<p class="picked"><span class="tag green">${icon('check', { size: 14 })} ${esc(dest.nom)}${dest.dep ? ` (${esc(dest.dep)})` : ''}</span></p>`
    : `<p class="picked"><button type="button" class="link" data-action="dest-home">${icon('home', { size: 16 })} Ici, à ${esc(home.nom)}</button></p>`;
  return `<header class="page-head"><a class="back" href="${state.tripLive ? '#partir' : '#'}">${icon('chevronLeft')}Retour</a><h1>Partir</h1></header>
  <div class="page partir-form">
    <section class="group" aria-labelledby="g-ou"><h2 class="group-title" id="g-ou">Où et quand</h2>
      <div class="group-body">
        <div class="row column"><label for="dest-q">Où</label>
          <input id="dest-q" type="search" inputmode="search" autocomplete="off" autocapitalize="words" spellcheck="false"
            placeholder="Commune ou code postal" value="${esc(d.query ?? '')}">
          <ul id="dest-results" class="results"${state.results.length ? '' : ' hidden'}>${state.results.map((c, i) => `<li><button type="button" data-action="pick-dest" data-index="${i}"><span>${esc(c.nom)}</span><span class="muted">${esc(c.cp || c.dep)}</span></button></li>`).join('')}</ul>
          ${chosen}
        </div>
        <div class="row column"><span id="l-depart">Départ</span>
          <div class="pair wide" role="group" aria-labelledby="l-depart">
            <select id="trip-date" aria-label="Jour du départ" data-title="Jour du départ">${dates.map((x) => option(x, capitalize(dayWord(x, today, { short: true })), d.date)).join('')}</select>
            <select id="trip-start" aria-label="Heure du départ" data-title="Heure du départ">${starts.map((t) => option(t, `à ${hourFr(t)}`, d.start)).join('')}</select>
          </div>
        </div>
        <div class="row column"><span id="l-retour">Retour</span>
          <div class="seg" role="radiogroup" aria-labelledby="l-retour">
            <button role="radio" aria-checked="${!d.night}" data-action="trip-night" data-value="non">Le jour même</button>
            <button role="radio" aria-checked="${d.night}" data-action="trip-night" data-value="oui">On dort là-bas</button></div>
          ${d.night
    ? `<div class="pair wide">
            <select id="trip-end-date" aria-label="Jour du retour" data-title="Jour du retour">${nightDates.map((x) => option(x, capitalize(dayWord(x, today, { short: true })), d.end_date)).join('')}</select>
            <select id="trip-end" aria-label="Heure du retour" data-title="Heure du retour">${nightEnds.map((t) => option(t, `vers ${hourFr(t)}`, d.end)).join('')}</select></div>`
    : `<div class="pair">
            <select id="trip-end" aria-label="Heure du retour" data-title="Heure du retour">${sameDayEnds.map((t) => option(t, `vers ${hourFr(t)}`, d.end)).join('')}</select>
            <span class="row-sum num">${esc(nbsp(`${hoursText(hours)} là-bas`))}</span></div>`}
        </div>
      </div>
      ${nights ? `<p class="group-note">${nights} nuit${nights > 1 ? 's' : ''} sur place.</p>` : ''}
    </section>
    <section class="group" aria-labelledby="g-comment"><h2 class="group-title" id="g-comment">Comment</h2>
      <div class="group-body">
        <div class="row column"><span id="l-aller">Pour y aller</span>
          <div class="modes" role="radiogroup" aria-labelledby="l-aller">
            <button role="radio" aria-checked="${d.car}" data-action="trip-car" data-value="oui">${icon('car', { size: 19 })}En voiture</button>
            <button role="radio" aria-checked="${!d.car}" data-action="trip-car" data-value="non">${icon('bus', { size: 19 })}Sans voiture</button></div>
        </div>
        <div class="row column"><span id="l-place">Sur place <em>(un ou plusieurs)</em></span>
          <div class="toggles${modes.length === 3 ? ' three' : ''}" role="group" aria-labelledby="l-place">${modes.map(([v, l, i]) =>
    `<button type="button" aria-pressed="${d.modes.includes(v)}" data-action="trip-mode" data-value="${v}">${icon(i, { size: 19 })}${l}${icon('check', { size: 16 })}</button>`).join('')}</div>
        </div>
        ${kids.length > 1 ? `<div class="row column"><span id="l-qui">Qui</span>
          <div class="toggles" role="group" aria-labelledby="l-qui">${kids.map((c, i) =>
    `<button type="button" aria-pressed="${d.kids.includes(c.id)}" data-action="trip-kid" data-value="${esc(c.id)}">${esc(c.name || `Enfant ${i + 1}`)}${icon('check', { size: 16 })}</button>`).join('')}</div>
        </div>` : ''}
      </div>
    </section>
    ${d.night ? `<section class="group" aria-labelledby="g-nuit"><h2 class="group-title" id="g-nuit">La nuit</h2>
      <div class="group-body">
        <div class="row"><span id="l-chambre">La chambre là-bas</span>
          <span class="counter" role="group" aria-labelledby="l-chambre">
            <button class="step-btn" data-action="trip-room" data-value="-1" aria-label="Moins chaud"${d.room_c <= S.room_c.min ? ' disabled' : ''}>${icon('minus', { size: 18 })}</button>
            <span class="counter-n" aria-live="polite">${d.room_c}°</span>
            <button class="step-btn" data-action="trip-room" data-value="1" aria-label="Plus chaud"${d.room_c >= S.room_c.max ? ' disabled' : ''}>${icon('plus', { size: 18 })}</button></span></div>
        <div class="row column"><span id="l-lit">Un lit là-bas</span>
          <div class="seg" role="radiogroup" aria-labelledby="l-lit">
            <button role="radio" aria-checked="${d.bed === true}" data-action="trip-bed" data-value="oui">Oui</button>
            <button role="radio" aria-checked="${d.bed === false}" data-action="trip-bed" data-value="non">Non, on l'emporte</button></div></div>
      </div>
      <p class="group-note">La gigoteuse suit la chambre. Sans thermomètre là-bas, gardez ${S.room_c.default}°.</p>
    </section>` : ''}
    ${d.error ? `<p class="error" role="alert">${esc(d.error)}</p>` : ''}
    <button class="btn cta" data-action="trip-go"${dest && d.kids.length ? '' : ' disabled'}>${luggage()}${d.night ? 'Préparer les affaires' : 'Préparer le sac'}</button>
    <p class="group-note center">${!dest ? 'Choisissez d\'abord où vous allez.' : !d.kids.length ? 'Choisissez au moins un enfant.' : 'Tout reste sur ce téléphone.'}</p>
  </div>`;
}

// ——— La liste ———
// Le ciel de là-bas, comme celui de Journée : la température en très grand devant le temps dessiné, le ressenti, et ce
// qui demande une précaution pendant la sortie. Dessous, comment on y va, et « Modifier ».
function tripSky(state, trip, plan) {
  const s = plan.sky;
  const R = state.bundle.rules;
  // Avec une nuit, les jours en court (« Sam. 11 h → dim. 17 h ») : l'heure du retour tient sur un petit écran.
  const short = (date) => dayWord(date, state.today, { short: true }).replace(/ \d+ .*$/, '');
  const end = trip.end_date === trip.date ? hourFr(trip.end) : `${short(trip.end_date).toLowerCase()} ${hourFr(trip.end)}`;
  const start = trip.end_date === trip.date ? hourFr(trip.start) : `${short(trip.date)} ${hourFr(trip.start)}`;
  const when = trip.end_date === trip.date ? `${capitalize(dayWord(trip.date, state.today))} · ${start} → ${end}` : `${capitalize(start)} → ${end}`;
  const nights = plan.nights;
  const stay = nights ? `${nights} nuit${nights > 1 ? 's' : ''}` : `${hoursText((toMin(trip.end) - toMin(trip.start)) / 60)} là-bas`;
  const how = [trip.car ? 'car' : null, ...trip.modes.map((m) => MODE_LABELS.find(([v]) => v === m)?.[2])].filter(Boolean);
  const howText = [trip.car ? 'En voiture' : 'Sans voiture', ...trip.modes.map((m) => MODE_LABELS.find(([v]) => v === m)?.[1].toLowerCase())].join(', ');
  let theme = '';
  let body;
  if (s) {
    const sky = { night: false, precipProb: s.precip_prob };
    const pic = weatherIcon(s.weather_code, sky);
    theme = (s.weather_code ?? 0) >= 51 || s.precip_prob >= 50 ? 'pluie' : [2, 3, 45, 48].includes(s.weather_code) ? 'nuageux' : s.feels_c <= 3 ? 'froid' : s.feels_c >= 27 ? 'chaleur' : '';
    const chips = [];
    const least = R.outfit.overlays.rain_cover_prob_at_least;
    if (s.rain && s.rain.prob >= least) {
      const at = s.rain.time !== s.time ? ` vers ${hourFr(s.rain.time)}` : '';
      chips.push(['umbrella', `${s.rain.prob >= 50 ? 'Pluie probable' : 'Averse possible'}${at} · ${s.rain.prob} %`]);
    }
    if (s.gust_kmh >= 40) chips.push(['wind', `Rafales ${Math.round(s.gust_kmh)} km/h`]);
    const temp = Number.isFinite(s.temp_c) ? s.temp_c : s.feels_c;
    body = `<div class="now">
        <div class="now-num"><div class="now-art">${skyArt(pic)}</div><p class="hero-big now-temp${String(Math.round(temp)).length > 2 ? ' long' : ''}">${Math.round(temp)}°</p></div>
        <p class="now-side"><span class="now-when">${esc(nbsp(`À ${hourFr(s.time)}`))}</span>
          <strong class="now-feels">Ressenti ${Math.round(s.feels_c)}°</strong></p>
      </div>
      <p class="sr-only">${esc(weatherWord(s.weather_code, sky))}</p>
      ${chips.length ? `<ul class="conds alerts" aria-label="À savoir là-bas">${chips.map(([n, t]) => `<li class="cond alert">${icon(n, { size: 16 })}<span>${esc(nbsp(t))}</span></li>`).join('')}</ul>` : ''}`;
  } else {
    body = `<div class="trip-nosky">${skyArt('cloud', { size: 48 })}<p>${esc(plan.loading ? 'Météo de là-bas en chargement…' : 'Météo de là-bas indisponible : la liste ne tient pas compte du temps.')}</p></div>`;
  }
  return `<header class="hero${theme ? ` hero--${theme}` : ''} trip-hero">
    <section class="sky" aria-label="Météo à ${esc(trip.dest.nom)}">
      <p class="trip-when">${icon('clock', { size: 18 })}<span>${esc(nbsp(when))}</span></p>
      ${body}
      <a class="trip-how" href="#partir/modifier" aria-label="${esc(`${howText}. Modifier la sortie`)}"><span class="trip-modes">${how.map((n) => icon(n, { size: 20 })).join('')}</span><strong>${esc(nbsp(stay))}</strong><span class="hours-toggle">Modifier</span>${chev(16)}</a>
    </section></header>`;
}

// La raison d'une ligne : « Une toutes les 3 h, et une de plus », « Averse possible vers 14 h »… Deux enfants : la part
// de chacun (« Léo 3, Zoé 2 »), ou à qui elle sert quand elle n'est que pour l'un.
function whyText(state, trip, x, kidsCount, now) {
  const M = state.bundle.messages;
  const labels = M.labels;
  const shared = state.bundle.rules.sac.shared_items.includes(x.id);
  const names = (items, sep = ', ') => (items ?? []).map((i) => labels.items_short[i] ?? i).join(sep);
  // Deux enfants : la part de chacun ; ce qu'il porte (tenue du dehors, rechange), pour chacun.
  if (x.per.length > 1) {
    if (x.per.every((p) => p.why?.[1]?.items?.length)) {
      const room = x.why?.[0] === 'pack.why.gigoteuse' ? `Chambre à ${x.why[1].room}° · ` : '';
      return room + x.per.map((p) => `${p.name} : ${names(p.why[1].items, room ? ' et ' : ', ')}${room ? ' dessous' : ''}`).join(' · ');
    }
    return x.per.map((p) => `${p.name}${p.qty ? ` ${p.qty}` : ''}`).join(', ');
  }
  const [id, params = {}] = x.why ?? [];
  let text = '';
  if (id === 'bag') {
    const today = params.day === state.today ? now : null;
    text = bagReason([x.id, params.reason, params.time], today);
    if (text && params.day && params.day !== trip.date) text = `${dayWord(params.day, state.today)}, ${text}`;
  } else if (id) {
    text = render(M, id, 'text', {
      ...params,
      every: params.every ? hoursText(params.every) : '',
      items: params.items ? (id === 'pack.why.gigoteuse' ? names(params.items, ' et ') : capitalize(names(params.items))) : '',
      times: params.times ? params.times.map(hourFr).join(' et ') : '',
    }) ?? '';
  }
  text = capitalize(text);
  if (kidsCount > 1 && !shared && x.per[0]) return text ? `${x.per[0].name} · ${text}` : x.per[0].name;
  return text;
}

function itemRow(state, trip, x, kidsCount, now) {
  const M = state.bundle.messages;
  const labels = M.labels;
  const name = x.label ? render(M, x.label[0], 'text', x.label[1]) : capitalize(labels.pack_items[x.id] ?? labels.items_short[x.id] ?? x.id);
  const why = whyText(state, trip, x, kidsCount, now);
  const done = Boolean(trip.checks?.[x.key]);
  return `<li><button class="pack-item" role="checkbox" aria-checked="${done}" data-action="pack" data-value="${esc(x.key)}">
      <span class="pack-ico">${packDrawing(x.id)}</span>
      <span class="pack-text"><strong>${esc(name)}${x.qty ? ` <span class="qty">× ${x.qty}</span>` : ''}</strong>${why ? `<span class="hint">${esc(nbsp(why))}</span>` : ''}</span>
      <span class="tick">${icon('check', { size: 16, stroke: 2.4 })}</span></button></li>`;
}

// Une habitude pas encore notée : la question, à la place de ce qu'elle ajouterait. Les biberons se règlent d'un coup :
// « Non », ou l'intervalle (« toutes les 3 h »).
function questionRow(state, q) {
  const S = state.bundle.rules.sac;
  const text = state.bundle.messages.labels.pack_questions[q.ask ?? q.key].replace('{name}', q.name);
  const answers = q.key === 'biberon'
    ? `<button class="btn small soft" data-action="care" data-kid="${esc(q.kid)}" data-key="biberon" data-value="non">Non</button>
      <label class="pick care-pick"><span>Oui</span>${chev(14)}<select data-action="care-bottle" data-kid="${esc(q.kid)}" data-title="Un biberon toutes les…" aria-label="Oui, un biberon toutes les…">
        <option value="" selected disabled>…</option>${S.bottle.every_h.map((h) => `<option value="${h}">${esc(hoursText(h))}</option>`).join('')}</select></label>`
    : `<button class="btn small tint" data-action="care" data-kid="${esc(q.kid)}" data-key="${q.key}" data-value="oui">Oui</button>
      <button class="btn small soft" data-action="care" data-kid="${esc(q.kid)}" data-key="${q.key}" data-value="non">Non</button>`;
  return `<li class="pack-q"><span class="pack-q-ico">${icon('info', { size: 18 })}</span><p>${esc(text)}</p><span class="pack-q-btns">${answers}</span></li>`;
}

function packCard(state, trip, group, rows, { questions = '', foot = '' } = {}) {
  const items = group.items;
  const done = items.filter((x) => trip.checks?.[x.key]).length;
  const title = state.bundle.messages.labels.pack_groups[group.id];
  return `<section class="card pack" aria-labelledby="pk-${group.id}">
    <div class="pack-head"><h2 class="card-title" id="pk-${group.id}">${esc(title)}</h2>${items.length ? `<span class="pack-count"><span class="num">${done}</span> sur <span class="num">${items.length}</span></span>` : ''}</div>
    <ul class="pack-list">${questions}${rows}</ul>${foot}</section>`;
}

// Le repère officiel du couchage, sous la valise (avant 2 ans) : la phrase courte, sa source au toucher.
function relayFoot(state, ids) {
  return ids.map((id) => {
    const msg = state.bundle.messages.messages[id];
    if (!msg) return '';
    const src = (msg.sources ?? []).map((sid) => state.sourcesById.get(sid)).filter(Boolean);
    return `<details class="pack-official"><summary>${icon('shield', { size: 18 })}<span>${esc(msg.short)}</span>${chev(16)}</summary>
      <p class="hint">${esc(msg.text)}</p>
      <p class="source">Repère officiel · ${src.map((s) => (s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.short ?? s.publisher)}</a>` : esc(s.short ?? s.publisher))).join(' · ')}</p></details>`;
  }).join('');
}

const QUESTIONS_AT_ONCE = 2;
export function viewPartirList(state, plan) {
  const trip = state.trip;
  const kidsCount = trip.kids.length;
  const now = state.now;
  const list = plan.list;
  const ahead = Math.round((Date.parse(`${trip.date}T00:00:00Z`) - Date.parse(`${state.today}T00:00:00Z`)) / 86400000);
  const cards = list.groups.map((g) => {
    const rows = g.items.map((x) => itemRow(state, trip, x, kidsCount, now)).join('');
    // Deux questions à la fois : les suivantes viennent une fois celles-ci répondues.
    const more = list.questions.length - QUESTIONS_AT_ONCE;
    const questions = g.id === 'sac'
      ? list.questions.slice(0, QUESTIONS_AT_ONCE).map((q) => questionRow(state, q)).join('')
        + (more > 0 ? `<li class="pack-more hint">${more === 1 ? 'Une autre question ensuite.' : `${more} autres questions ensuite.`}</li>` : '')
      : '';
    return packCard(state, trip, g, rows, { questions, foot: g.id === 'valise' ? relayFoot(state, list.relays) : '' });
  }).join('');
  const extras = state.packExtras;
  const mine = { id: 'vos', items: extras.map((name) => ({ key: `vos:${name}`, name })) };
  const mineRows = mine.items.map((x) => `<li class="pack-mine"><button class="pack-item" role="checkbox" aria-checked="${Boolean(trip.checks?.[x.key])}" data-action="pack" data-value="${esc(x.key)}">
      <span class="pack-ico">${icon('bag', { size: 22 })}</span><span class="pack-text"><strong>${esc(x.name)}</strong></span>
      <span class="tick">${icon('check', { size: 16, stroke: 2.4 })}</span></button>
      <button class="pack-x" data-action="pack-remove" data-value="${esc(x.name)}" aria-label="${esc(`Retirer ${x.name} de vos affaires`)}">${icon('x', { size: 18 })}</button></li>`).join('');
  const add = `<form class="pack-add" data-form="pack-add"><label class="sr-only" for="pack-new">Ajouter un objet à vos affaires</label>
      <input id="pack-new" type="text" maxlength="40" autocomplete="off" placeholder="Ajouter un objet" enterkeyhint="done">
      <button class="btn small tint" type="submit">Ajouter</button></form>`;
  const note = !plan.sky ? '' : ahead >= 3 ? `<p class="hint page-note">Prévision à ${ahead} jours : ce que demande le temps peut encore changer.</p>` : '';
  return `<header class="page-head"><a class="back" href="#">${icon('chevronLeft')}Retour</a><h1>${esc(trip.dest.nom)}</h1></header>
  ${tripSky(state, trip, plan)}
  <main class="content no-tabbar partir">
    ${note}
    ${cards}
    ${packCard(state, trip, mine, mineRows, { foot: add })}
    <button class="btn cta" data-action="pack-share" aria-describedby="pack-pour">${icon('send', { size: 19 })}Envoyer la liste</button>
    <p class="hint fiche-for" id="pack-pour">À l'autre parent, pour finir le sac à deux.</p>
    <p class="hint page-note center">Quantités indicatives : des suggestions pratiques, à ajuster à vos habitudes. Les biberons, la tétine et le doudou se changent dans la fiche de l'enfant.</p>
    <button class="link center danger" data-action="trip-clear">${state.confirmClear ? 'Toucher à nouveau pour effacer' : 'Effacer cette sortie'}</button>
  </main>`;
}

// La liste en texte, pour l'envoyer : « ☐ Couches × 3 », ce qui est pris coché.
export function tripText(state, plan) {
  const trip = state.trip;
  const M = state.bundle.messages;
  const labels = M.labels;
  const same = trip.end_date === trip.date;
  const head = `Superbébé · ${trip.dest.nom}, ${dayWord(trip.date, state.today)} ${hourFr(trip.start)} → ${same ? '' : `${dayWord(trip.end_date, state.today)} `}${hourFr(trip.end)}`;
  const line = (done, text) => `${done ? '☑' : '☐'} ${text}`;
  const groups = plan.list.groups.map((g) => [labels.pack_groups[g.id], ...g.items.map((x) => {
    const name = x.label ? render(M, x.label[0], 'text', x.label[1]) : capitalize(labels.pack_items[x.id] ?? labels.items_short[x.id] ?? x.id);
    return line(trip.checks?.[x.key], `${name}${x.qty ? ` × ${x.qty}` : ''}`);
  })].join('\n'));
  const extras = state.packExtras.length ? [[labels.pack_groups.vos, ...state.packExtras.map((n) => line(trip.checks?.[`vos:${n}`], n))].join('\n')] : [];
  return [head, ...groups, ...extras].join('\n\n');
}

// Une sortie qui reste à venir ou en cours : son libellé pour les entrées (« Annecy, samedi »).
export const tripLabel = (trip, today) => `${trip.dest.nom}, ${dayWord(trip.date, today)}`;
