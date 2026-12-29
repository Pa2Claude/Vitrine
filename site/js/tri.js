/** Filtres et tris d'une boutique. Fonctions pures : elles ne touchent ni à la page ni au réseau. */
import { AUTRE, NOMS_TYPES } from './types.js';
import { simplifier, texteRecherche, typeDe } from './titres.js';

export const TRIS = {
  vendeur: 'Les plus récents',
  prix: 'Prix croissant',
  '-prix': 'Prix décroissant',
  ventes: 'Les plus vendus',
};

const COMPARER = {
  prix: (a, b) => (a.prix ?? Infinity) - (b.prix ?? Infinity),
  '-prix': (a, b) => (b.prix ?? -1) - (a.prix ?? -1),
  ventes: (a, b) => (b.ventes ?? 0) - (a.ventes ?? 0),
};

/** Le choix « Marque pas écrite dans le titre ». */
export const SANS_MARQUE = '-';

/** `criteres` : { q, type, min, max (en yuans), stock, nouveau, marque, marquesDe(a), dansRayon(a) } */
export function correspond(a, { mots = [], type, min, max, stock, nouveau, marque, marquesDe, dansRayon }) {
  if (type && typeDe(a) !== type) return false;
  if (marque && !(marque === SANS_MARQUE ? !marquesDe(a).size : marquesDe(a).has(marque))) return false;
  if (dansRayon && !dansRayon(a)) return false;
  if (nouveau && !a.nouveau) return false;
  if (stock && a.stock === 0) return false;
  if (min !== null && min !== undefined && !(a.prix >= min)) return false;
  if (max !== null && max !== undefined && !(a.prix !== null && a.prix <= max)) return false;
  if (!mots.length) return true;
  const texte = texteRecherche(a);
  return mots.every(m => texte.includes(m));
}

/** « jeans » doit aussi trouver « jean ». */
export const decouper = q => simplifier(q).split(/\s+/).filter(Boolean).map(m => (/^[a-z]{4,}s$/.test(m) ? m.slice(0, -1) : m));

export function filtrer(articles, criteres) {
  const c = { ...criteres, mots: decouper(criteres.q ?? '') };
  const gardes = articles.filter(a => correspond(a, c));
  const comparer = COMPARER[criteres.tri];
  return comparer ? gardes.sort(comparer) : gardes;
}

/** Nombre d'articles par type, en tenant compte des autres filtres. Du plus fourni au moins fourni, « Autres » à la fin. */
export function compterTypes(articles, criteres) {
  const c = { ...criteres, type: null, mots: decouper(criteres.q ?? '') };
  const comptes = new Map();
  for (const a of articles) {
    const type = typeDe(a);
    comptes.set(type, (comptes.get(type) ?? 0) + (correspond(a, c) ? 1 : 0));
  }
  return [...comptes].map(([id, n]) => ({ id, nom: NOMS_TYPES[id], n })).sort((a, b) => (a.id === AUTRE) - (b.id === AUTRE) || b.n - a.n);
}
