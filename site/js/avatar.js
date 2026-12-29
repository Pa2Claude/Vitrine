/** Le rond d'un vendeur : son logo, ou la première lettre de son nom sur une couleur qui ne change pas. */
import { h, photo } from './dom.js';
import { etat } from './etat.js';
import { vignette } from './images.js';

const TEINTES = 6;

function teinte(cle) {
  let n = 7;
  for (const c of cle) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n % TEINTES;
}

/** Un nom chinois est annoncé comme tel : le navigateur choisit alors la bonne écriture. */
export const langue = nom => (/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uff60]/.test(nom ?? '') ? 'zh-Hans' : null);

/** Le nom à montrer : ton surnom s'il y en a un, sinon le vrai. */
export const nomDe = b => b.surnom || b.nom || `Boutique ${b.id}`;

/** `neuf` : un anneau dit qu'il y a des nouveautés. */
export function avatar(b, { neuf = false } = {}) {
  const logo = b.logo ?? etat.perso.boutiques[`${b.plateforme}:${b.id}`]?.logo;
  return h('span.avatar', { class: neuf ? 'neuf' : null, 'aria-hidden': 'true', 'data-teinte': logo ? null : teinte(`${b.plateforme}:${b.id}`) },
    logo ? photo(vignette(logo, 200), { paresseux: false, secours: logo }) : [...(b.nom || '?')][0].toUpperCase());
}
