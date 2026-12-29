/**
 * Kakobuy achète en Chine à ta place, puis t'envoie le colis.
 * Un bouton Kakobuy copie le lien d'origine (Weidian, Taobao…) et ouvre Kakobuy : il reste à coller le lien dans sa recherche.
 */
import { annoncer, copierMaintenant, h, tactile } from './dom.js';
import { etat } from './etat.js';
import { lienOrigine } from './liens.js';

const SITE = 'https://www.kakobuy.com/';

/**
 * Ce que le bouton copie et ouvre, pour un article ou une boutique.
 *   - `direct` : Kakobuy laisse ouvrir la fiche depuis cette connexion. Le lien est alors déjà dans l'adresse.
 *   - `nature` : « nom » quand Taobao cache le lien de l'article. On copie son titre chinois à la place.
 */
export function chezKakobuy({ type = 'article', plateforme, id, titre }, { bloque = true } = {}) {
  const lien = lienOrigine(type, plateforme, id);
  const direct = !!lien && type === 'article' && !bloque;
  return {
    copie: lien ?? (titre?.zh || titre?.en || ''),
    nature: lien ? 'lien' : 'nom',
    direct,
    url: direct ? `${SITE}item/details?url=${encodeURIComponent(lien)}` : SITE,
  };
}

/** À la suite de « Dans Kakobuy, … ». */
export const commentColler = () => (tactile() ? 'appuie longtemps dans la recherche, puis « Coller »' : 'clique dans la recherche, puis Ctrl + V');

export function boutonKakobuy(a, balise, ...contenu) {
  const { url, copie, nature, direct } = chezKakobuy(a, etat.kakobuy);
  const surClic = () => {
    if (!copierMaintenant(copie)) annoncer(`Le ${nature} n'a pas pu être copié. Copie-le toi-même avant d'aller dans Kakobuy.`);
    else annoncer(direct ? 'Lien copié, et Kakobuy est ouvert.' : `${nature === 'lien' ? 'Lien' : 'Nom'} copié. Dans Kakobuy, ${commentColler()}.`);
  };
  return h(balise, {
    href: url, target: '_blank', rel: 'noopener noreferrer', title: `Copie le ${nature} et ouvre Kakobuy`,
    onclick: surClic, onauxclick: e => { if (e.button === 1) surClic(); },
  }, contenu);
}
