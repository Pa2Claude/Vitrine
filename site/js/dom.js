/**
 * Petits outils pour fabriquer la page.
 * Tout ce qui vient d'un vendeur passe par `h()` : le texte reste du texte, jamais du code.
 */
const SVG = 'http://www.w3.org/2000/svg';

const ICONES = {
  loupe: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20.5 20.5 16 16',
  coeur: 'M12 20.5S3.5 15.6 3.5 9.3A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 8.5 2.9c0 6.3-8.5 11.2-8.5 11.2Z',
  etoile: 'm12 3 2.7 5.9 6.3.7-4.7 4.3 1.3 6.3L12 17l-5.6 3.2 1.3-6.3L3 9.6l6.3-.7Z',
  reglages: 'M4 7h9m4 0h3M4 17h3m4 0h9M15 4.5v5M9 14.5v5',
  boutique: 'M4 11v8a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-8M4.5 3.5h15L21.5 9a3.2 3.2 0 0 1-6.3 0 3.2 3.2 0 0 1-6.4 0 3.2 3.2 0 0 1-6.3 0z',
  article: 'M12 4a2 2 0 1 1 2 2.5c-1 .4-2 1-2 2.5l9 6.5V18H3v-2.5L12 9',
  externe: 'M14 4h6v6M20 4l-9 9M19 14.5v4A1.5 1.5 0 0 1 17.5 20h-12A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5h4',
  copier: 'M10.5 8.5h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM5 15.5h-.5a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V5',
  rafraichir: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6',
  fermer: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  corbeille: 'M4 6.5h16M9.5 6.5V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1.5M6 6.5l.9 12.6a1.5 1.5 0 0 0 1.5 1.4h7.2a1.5 1.5 0 0 0 1.5-1.4L18 6.5',
  retour: 'M15 5l-7 7 7 7',
  suivant: 'M9 5l7 7-7 7',
  signet: 'M7.5 3.5h9A1.5 1.5 0 0 1 18 5v15.5l-6-4.3-6 4.3V5a1.5 1.5 0 0 1 1.5-1.5Z',
  crayon: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19 4 20ZM13.5 7l3.5 3.5',
  capture: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 10h8M8 14h5',
  valide: 'M4.5 12.5l5 5L20 6.5',
  autres: 'M5 12h.01M12 12h.01M19 12h.01',
  alerte: 'M12 9v5M12 16.8v.4M12 3.5 2.5 20h19z',
};

export function icone(nom) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icone ${nom}`);
  svg.setAttribute('aria-hidden', 'true');
  const trait = document.createElementNS(SVG, 'path');
  trait.setAttribute('d', ICONES[nom]);
  svg.append(trait);
  return svg;
}

/** Une adresse reçue d'un site ne doit jamais pouvoir exécuter du code. */
const adresseSure = v => /^(?:https?:\/\/|\/(?!\/)|#)/i.test(v);

/** Espaces insécables du français : un « », un deux-points, un € ou un point de séparation ne commence jamais une ligne. */
const insecable = t => t.replace(/« /g, '«\u00a0').replace(/ (?=[»:;!?%€¥·])/g, '\u00a0');

/**
 * h('p.prix', { title: 'Prix' }, 'texte', autreElement)
 * Une propriété `onclick` devient un écouteur ; `style` reçoit un objet ; `null`, `false` et `undefined` sont ignorés.
 */
export function h(balise, proprietes, ...enfants) {
  const [nom, ...classes] = balise.split('.');
  const el = document.createElement(nom);
  if (classes.length) el.className = classes.join(' ');
  for (const [cle, v] of Object.entries(proprietes ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (typeof v === 'function') el.addEventListener(cle.slice(2), v);
    else if (cle === 'class') el.classList.add(...v.split(' '));
    else if (cle === 'style') for (const [nom, valeur] of Object.entries(v)) el.style.setProperty(nom, valeur);
    else if ((cle === 'href' || cle === 'src') && !adresseSure(v)) continue;
    else el.setAttribute(cle, v === true ? '' : v);
  }
  el.append(...enfants.flat(Infinity).filter(e => e !== undefined && e !== null && e !== false).map(e => (typeof e === 'string' ? insecable(e) : e)));
  return el;
}

/** Lien vers un autre site, ouvert dans un nouvel onglet sans rien dire de nous. */
export const lienExterne = (balise, href, ...enfants) => h(balise, { href, target: '_blank', rel: 'noopener noreferrer' }, ...enfants);

/** Met les enfants dans l'ordre voulu en touchant le moins possible à la page (les images ne clignotent pas). */
export function aligner(parent, voulus) {
  let courant = parent.firstChild;
  for (const el of voulus) {
    if (el === courant) courant = courant.nextSibling;
    else parent.insertBefore(el, courant);
  }
  while (courant) {
    const suivant = courant.nextSibling;
    courant.remove();
    courant = suivant;
  }
}

/** Photo qui s'efface proprement si elle ne charge pas. */
export function photo(src, { alt = '', paresseux = true, secours } = {}) {
  if (!src) return h('span.photo-absente', { 'aria-hidden': 'true' });
  const img = h('img', { alt, loading: paresseux ? 'lazy' : 'eager', decoding: 'async', referrerpolicy: 'no-referrer' });
  let essai = 0;
  img.addEventListener('error', () => {
    // La miniature n'existe pas toujours : on tente alors la photo d'origine.
    if (secours && essai++ === 0) img.src = secours;
    else img.replaceWith(h('span.photo-absente', { 'aria-hidden': 'true' }));
  });
  img.src = src;
  return img;
}

let minuterie;
/** Petit message en bas de l'écran. `action` : { texte, faire }. */
export function annoncer(texte, action) {
  const zone = document.getElementById('annonces');
  clearTimeout(minuterie);
  const duree = action || texte.length > 60 ? 7000 : 3200;
  const effacer = () => zone.replaceChildren();
  // Si un autre onglet est passé devant, le message t'attend.
  const effacerSiVu = () => {
    if (!document.hidden) return effacer();
    document.addEventListener('visibilitychange', () => { clearTimeout(minuterie); minuterie = setTimeout(effacerSiVu, duree); }, { once: true });
  };
  zone.replaceChildren(h('p', null, texte, action && h('button', { type: 'button', onclick: () => { effacer(); action.faire(); } }, action.texte)));
  minuterie = setTimeout(effacerSiVu, duree);
}

/**
 * Copie sans attendre. Le presse-papiers moderne ne convient pas ici : il répond trop tard quand le même clic
 * ouvre un autre onglet, et il est réservé aux sites en https, donc absent sur l'iPhone.
 */
export function copierMaintenant(texte) {
  if (!texte) return false;
  const avant = document.activeElement;
  const zone = h('textarea.cache', { readonly: true, 'aria-hidden': 'true' });
  zone.value = texte;
  document.body.append(zone);
  zone.focus({ preventScroll: true });
  zone.setSelectionRange(0, texte.length);
  let fait = false;
  try { fait = document.execCommand('copy'); } catch { /* refusé par le navigateur */ }
  zone.remove();
  avant?.focus?.({ preventScroll: true });
  return fait;
}

export async function copier(texte, message = 'Copié') {
  const fait = copierMaintenant(texte) || await navigator.clipboard?.writeText(texte).then(() => true, () => false);
  annoncer(fait ? message : "Ton navigateur a refusé de copier. Réessaie.");
}

/** Vrai sur un écran tactile : les conseils parlent alors de doigt, pas de clavier. */
export const tactile = () => matchMedia('(pointer: coarse)').matches;

export function ilYA(instant) {
  const minutes = Math.round((Date.now() - instant) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const heures = Math.round(minutes / 60);
  return heures < 48 ? `il y a ${heures} h` : `il y a ${Math.round(heures / 24)} jours`;
}

/** « 1 234,5 ». Le navigateur sait le faire, mais il lui faut un moment pour s'y mettre la première fois. */
export function ecrireNombre(v, decimales = 0) {
  const [entier, reste] = v.toFixed(decimales).split('.');
  return entier.replace(/\B(?=(?:\d{3})+$)/g, '\u202f') + (reste ? ',' + reste : '');
}

export const pluriel = (n, mot, motPluriel = mot + 's') => `${ecrireNombre(n)} ${n > 1 ? motPluriel : mot}`;
