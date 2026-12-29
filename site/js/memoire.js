/** Boutiques gardées en mémoire pendant la visite : revenir en arrière est immédiat. */
import { suivre } from './api.js';

const GARDEES = 8;
const boutiques = new Map(); // « plateforme:id » → boutique

export const boutiqueEnMemoire = (plateforme, id) => boutiques.get(`${plateforme}:${id}`) ?? null;

function preparer(plateforme, id) {
  const cle = `${plateforme}:${id}`;
  const b = boutiques.get(cle) ?? { plateforme, id, infos: null, articles: new Map(), rayons: [], duRayon: new Map(), anciens: new Map(), lu: 0, tronque: false, alerte: null, complete: false };
  boutiques.delete(cle);
  boutiques.set(cle, b);
  if (boutiques.size > GARDEES) boutiques.delete(boutiques.keys().next().value);
  return b;
}

/** Charge une boutique. `surChangement(boutique)` est appelé à chaque arrivage. */
export async function chargerBoutique(plateforme, id, surChangement, { frais = false, signal } = {}) {
  const b = preparer(plateforme, id);
  await suivre(`/api/boutique/${plateforme}/${id}${frais ? '?frais=1' : ''}`, m => {
    if (m.e === 'infos') b.infos = m.infos;
    else if (m.e === 'rayons') b.rayons = m.rayons;
    else if (m.e === 'articles') for (const a of m.liste) b.articles.set(a.empreinte, a);
    else if (m.e === 'fin') {
      b.articles = new Map(m.cles.filter(c => b.articles.has(c)).map(c => [c, b.articles.get(c)]));
      Object.assign(b, { lu: m.lu, tronque: m.tronque, alerte: m.alerte ?? null, complete: true });
    }
    surChangement(b);
  }, signal);
  return b;
}

/**
 * Charge des rayons du vendeur. `b.duRayon` retient les articles de chacun, et `b.anciens` ceux que la liste de la boutique
 * ne contient pas, parce qu'ils sont trop vieux.
 */
export async function chargerRayons(b, numeros, surChangement, signal) {
  const enCours = new Map(numeros.map(n => [n, new Set()]));
  await suivre(`/api/boutique/${b.plateforme}/${b.id}/rayons?n=${numeros.join()}`, m => {
    if (m.e === 'rayon') {
      for (const a of m.liste) {
        enCours.get(m.rayon)?.add(a.empreinte);
        if (!b.articles.has(a.empreinte)) b.anciens.set(a.empreinte, a);
      }
    } else if (m.e === 'rayon-fini') b.duRayon.set(m.rayon, enCours.get(m.rayon));
    surChangement(enCours);
  }, signal);
}

export const tousLesArticles = b => [...b.articles.values(), ...[...b.anciens].filter(([cle]) => !b.articles.has(cle)).map(([, a]) => a)];

/** Retrouve un article déjà vu, pour afficher sa fiche sans attendre. */
export function articleEnMemoire(plateforme, id) {
  for (const b of boutiques.values()) {
    if (b.plateforme !== plateforme) continue;
    for (const a of tousLesArticles(b)) if (a.id === id) return { ...a, boutique: b.infos };
  }
  return null;
}
