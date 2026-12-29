/** Choisit le titre français d'un article, et demande une vraie traduction seulement quand c'est utile. */
import { envoyer } from './api.js';
import { gloseComplete, gloseFiable, motsFrancais, titreDeSecours } from './glose.js';
import { NOMS_TYPES, typeArticle } from './types.js';

const connues = new Map(); // texte → français
let attente = new Map(); // texte → fonctions à rappeler
let minuterie = null;
let epuiseJusqua = 0;

const original = a => a.titre.zh || a.titre.en || '';
const francais = a => a.titre.fr ?? connues.get(original(a)) ?? null;

/** Titre court des cartes : l'abrégé quand il suffit, sinon la traduction. */
export function titreCarte(a) {
  const texte = original(a);
  if (gloseFiable(texte)) return titreDeSecours(texte);
  return francais(a) ?? titreDeSecours(texte) ?? (a.titre.en || texte || 'Article sans titre');
}

/** Titre complet de la fiche : la traduction d'abord, sauf pour un titre court dont on connaît chaque mot. */
export function titreComplet(a) {
  const texte = original(a);
  return (gloseComplete(texte) ? null : francais(a)) ?? titreDeSecours(texte) ?? (a.titre.en || texte || 'Article sans titre');
}

export const traductionUtile = a => !!original(a) && !francais(a) && !gloseFiable(original(a));
export const traductionEpuisee = () => Date.now() < epuiseJusqua;

/** Demande la traduction d'un texte. Les demandes proches sont regroupées en un seul envoi. */
export function traduire(texte, rappel) {
  if (connues.has(texte)) return rappel(connues.get(texte));
  if (traductionEpuisee()) return;
  if (!attente.has(texte)) attente.set(texte, []);
  attente.get(texte).push(rappel);
  minuterie ??= setTimeout(envoyerAttente, 150);
}

export function traduireTitre(a, rappel) {
  if (!gloseComplete(original(a))) traduire(original(a), rappel);
}

async function envoyerAttente() {
  const lot = [...attente].slice(0, 40);
  for (const [texte] of lot) attente.delete(texte);
  minuterie = attente.size ? setTimeout(envoyerAttente, 400) : null;
  try {
    const { traductions, epuise } = await envoyer('/api/traduire', { textes: lot.map(([t]) => t) });
    if (epuise) epuiseJusqua = Date.now() + 3600_000;
    for (const [texte, rappels] of lot) {
      const fr = traductions[texte.replace(/\s+/g, ' ').trim()];
      if (!fr) continue;
      connues.set(texte, fr);
      for (const r of rappels) r(fr);
    }
  } catch { /* pas de traduction : le titre abrégé reste affiché */ }
}

// ---------------------------------------------------------------- Recherche dans une boutique

/** Minuscules et sans accents, pour que « délavé » et « delave » se valent. */
export const simplifier = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const types = new WeakMap();
export function typeDe(a) {
  if (!types.has(a)) types.set(a, typeArticle(a.titre));
  return types.get(a);
}

const textes = new WeakMap();
/** Tout ce qui permet de retrouver un article : ses titres dans chaque langue, son type et sa description en français. */
export function texteRecherche(a) {
  const garde = textes.get(a);
  const fr = francais(a);
  if (garde && garde.fr === fr) return garde.texte;
  const texte = simplifier([fr, a.titre.en, a.titre.zh, NOMS_TYPES[typeDe(a)], ...motsFrancais(a.titre.zh), ...motsFrancais(a.titre.en)].join(' '));
  textes.set(a, { fr, texte });
  return texte;
}
