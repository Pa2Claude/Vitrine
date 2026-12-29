/** Chercher un vendeur par son nom, et montrer ce qu'on trouve. Sert à la page de recherche et aux captures. */
import { suivre } from './api.js';
import { avatar, langue, nomDe } from './avatar.js';
import { lienBoutique } from './carte.js';
import { h, icone, photo } from './dom.js';
import { etat } from './etat.js';
import { vignette } from './images.js';
import { PLATEFORMES } from './liens.js';

const PROCHES_MAX = 8;
const finies = new Map(); // recherches déjà faites pendant cette visite
/** Un site en panne rend la recherche incomplète : on ne la refait pas tout de suite, sinon il bloque plus longtemps. */
const REESSAYER = 2 * 60_000;

/** Les vendeurs trouvés : ceux qui portent ce nom, ceux qui s'en rapprochent, et les autres. */
export function trier(boutiques) {
  const toutes = [...boutiques.values()];
  return {
    exactes: toutes.filter(b => b.exact),
    proches: toutes.filter(b => !b.exact && b.proche).sort((a, b) => b.proche - a.proche).slice(0, PROCHES_MAX),
    autres: toutes.filter(b => !b.exact && !b.proche),
  };
}

/**
 * Lance la recherche et prévient à chaque nouveauté, en commençant tout de suite par « rien pour l'instant ».
 * `titres` : articles vus sur une capture, qui aident à retrouver le vendeur. `coupe` : on n'a que le début du nom.
 * `refaire` : tu as demandé une nouvelle recherche.
 */
export function chercherVendeur(texte, { titres = [], coupe = false, refaire = false } = {}, surChangement, signal) {
  const cle = JSON.stringify([texte, titres, coupe]);
  const garde = finies.get(cle);
  if (garde && !refaire && (!garde.alertes.size || Date.now() - garde.finie < REESSAYER)) return surChangement(garde);
  const r = { boutiques: new Map(), articles: new Map(), alertes: new Set(), fini: false, erreur: null };
  surChangement(r);
  const demande = new URLSearchParams([['q', texte], ...titres.map(t => ['t', t]), ...(coupe ? [['coupe', '1']] : [])]);
  suivre('/api/recherche?' + demande, m => {
    if (m.e === 'boutiques') {
      for (const b of m.liste) {
        const id = `${b.plateforme}:${b.id}`;
        const avant = r.boutiques.get(id);
        r.boutiques.set(id, { ...avant, ...b, exact: !!(avant?.exact || b.exact), proche: Math.max(avant?.proche ?? 0, b.proche ?? 0), logo: b.logo ?? avant?.logo, vignettes: b.vignettes ?? avant?.vignettes });
      }
    } else if (m.e === 'articles') for (const a of m.liste) r.articles.set(`${a.plateforme}:${a.empreinte}`, a);
    else if (m.e === 'alerte') r.alertes.add(m.message);
    else if (m.e === 'fin') {
      r.fini = true;
      r.finie = Date.now();
      finies.set(cle, r);
    }
    surChangement(r);
  }, signal).catch(e => {
    if (e.name === 'AbortError') return;
    r.fini = true;
    r.erreur = e;
    surChangement(r);
  });
}

/** Ce qui a manqué pendant la recherche, avec de quoi la refaire. */
export const manques = (r, relancer) => r.fini && r.alertes.size > 0 && h('div.manques', { role: 'status' },
  h('div', null, [...r.alertes].map(texte => h('p', null, texte)), h('p', null, 'Il manque peut-être des résultats.')),
  h('button', { type: 'button', onclick: relancer }, icone('rafraichir'), 'Relancer la recherche'));

/** Un vendeur trouvé : son nom et quelques-unes de ses photos. */
export function carteVendeur(b) {
  const surnom = etat.perso.boutiques[`${b.plateforme}:${b.id}`]?.surnom;
  const nom = nomDe({ ...b, surnom });
  return h('a.vendeur', { href: lienBoutique(b) },
    h('span.qui', null, avatar(b), h('span', null, h('strong', { lang: langue(nom) }, nom), h('span.infos', null, [surnom && b.nom, PLATEFORMES[b.plateforme]].filter(Boolean).join(' · '))), icone('suivant')),
    b.vignettes?.length > 1 && h('span.vendeur-photos', null, b.vignettes.map(v => photo(vignette(v), { secours: v }))));
}

/** La place du vendeur cherché, tant qu'on ne sait pas qui c'est. */
export const placeVendeur = () => h('div.vendeurs', { 'aria-hidden': 'true' }, h('div.vendeur.vide'));

/** Titre de l'aide, sous les noms proches. */
export const aucunDEux = proches => (proches.length > 1 ? "Ce n'est aucun d'eux ?" : "Ce n'est pas lui ?");

/**
 * Quand personne ne porte exactement ce nom, on propose les vendeurs qui s'en rapprochent.
 * À montrer seulement une fois la recherche finie : avant, le bon nom peut encore arriver.
 */
export const nomsProches = (proches, { exact = false } = {}) => proches.length > 0 && h('section.proches', null,
  h('h2', null, 'Noms proches'),
  !exact && h('p.infos', null, `Aucun vendeur ne porte exactement ce nom. ${proches.length > 1 ? 'Voici les plus ressemblants, le plus proche en premier.' : 'Voici le plus ressemblant.'}`),
  h('div.vendeurs', null, proches.map(carteVendeur)));
