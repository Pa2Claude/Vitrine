/**
 * Ce qui t'appartient : boutiques enregistrées, favoris, wishlist, historique, réglages.
 * Tout reste dans le fichier donnees/perso.json, sur ce PC. Le téléphone lit et modifie le même fichier.
 */
import { ErreurSource, introuvable } from './reseau.js';
import * as sauvegardes from './sauvegardes.js';
import { ecrire, lire } from './stockage.js';

const FICHIER = 'perso.json';
/** Nombre d'éléments gardés dans chaque rubrique (les plus anciens partent d'abord). */
const RUBRIQUES = { boutiques: 300, favoris: 1500, liste: 500, vus: 60, reglages: 40 };
const TAILLE_MAX = 8000;

const PLATEFORMES = ['weidian', 'taobao', '1688'];
const objet = v => !!v && typeof v === 'object' && !Array.isArray(v);
const identifie = v => objet(v) && PLATEFORMES.includes(v.plateforme) && typeof v.id === 'string' && v.id !== '';
const article = v => identifie(v) && objet(v.titre) && (!v.boutique || identifie(v.boutique));
/** Un élément abîmé empêcherait une page de s'afficher : on ne garde que ce que le site sait relire. */
const VALABLES = {
  boutiques: v => identifie(v) && typeof v.nom === 'string', favoris: article, liste: article, vus: article,
  reglages: v => ['number', 'string', 'boolean'].includes(typeof v),
};
const acceptable = (rubrique, cle, valeur) => typeof cle === 'string' && cle !== '' && cle.length <= 260 && cle !== '__proto__'
  && VALABLES[rubrique](valeur) && JSON.stringify(valeur).length <= TAILLE_MAX;

let rubriques = null; // nom → Map(clé → valeur)

const ranger = donnees => Object.fromEntries(Object.keys(RUBRIQUES).map(n => [n,
  new Map(Object.entries(objet(donnees[n]) ? donnees[n] : {}).filter(([, v]) => VALABLES[n](v)))]));

async function charger() {
  if (rubriques) return rubriques;
  let garde = await lire(FICHIER);
  if (!objet(garde)) garde = await sauvegardes.laPlusRecente(); // fichier abîmé ou effacé : on reprend la dernière copie
  rubriques ??= ranger(objet(garde) ? garde : {});
  return rubriques;
}

const enObjet = () => Object.fromEntries(Object.entries(rubriques).map(([n, m]) => [n, Object.fromEntries(m)]));

export async function tout() {
  await charger();
  return enObjet();
}

/** Ajoute, remplace (`valeur`) ou retire (`valeur: null`) un seul élément : deux appareils ne s'écrasent pas. */
export async function modifier({ rubrique, cle, valeur }) {
  const limite = Object.hasOwn(RUBRIQUES, rubrique ?? '') && RUBRIQUES[rubrique];
  if (!limite || (valeur === null ? typeof cle !== 'string' : !acceptable(rubrique, cle, valeur))) return false;
  await charger();
  await sauvegardes.copierUneFoisParJour(enObjet());
  const m = rubriques[rubrique];
  m.delete(cle);
  if (valeur !== null) m.set(cle, valeur);
  while (m.size > limite) m.delete(m.keys().next().value);
  ecrire(FICHIER, enObjet);
  return true;
}

/** Ajoute des champs à un élément, s'il existe encore. */
export async function completer(rubrique, cle, plus) {
  const m = (await charger())[rubrique];
  if (!m.has(cle)) return;
  m.set(cle, { ...m.get(cle), ...plus });
  ecrire(FICHIER, enObjet);
}

export async function vider(rubrique) {
  if (!Object.hasOwn(RUBRIQUES, rubrique ?? '')) return false;
  await charger();
  await sauvegardes.copierUneFoisParJour(enObjet());
  rubriques[rubrique].clear();
  ecrire(FICHIER, enObjet);
  return true;
}

/** Remet tes données comme dans une copie. Rend le nom de la copie faite juste avant, pour pouvoir annuler. */
export async function revenir(nom) {
  const copie = await sauvegardes.relire(nom);
  if (!objet(copie)) throw introuvable("Cette copie n'existe plus.");
  await charger();
  const avant = await sauvegardes.copierMaintenant(enObjet());
  rubriques = ranger(copie);
  ecrire(FICHIER, enObjet);
  return avant;
}

/**
 * Ajoute les données rapportées d'un autre PC. Rien de ce qui est ici ne disparaît ; pour un même élément, c'est le fichier qui compte.
 * Rend le nom de la copie faite juste avant, pour pouvoir annuler.
 */
export async function reprendre(fichier) {
  const venues = Object.entries(ranger(objet(fichier) ? fichier : {})).map(([n, m]) => [n, [...m].filter(([cle, v]) => acceptable(n, cle, v))]);
  if (!venues.some(([, liste]) => liste.length)) throw new ErreurSource("Ce fichier ne vient pas de Vitrine, ou il est vide.", { genre: 'refus' });
  await charger();
  const avant = await sauvegardes.copierMaintenant(enObjet());
  for (const [n, liste] of venues) {
    const ensemble = [...new Map([...rubriques[n], ...liste])].sort(([, a], [, b]) => (a.t ?? 0) - (b.t ?? 0)); // le plus ancien en premier
    rubriques[n] = new Map(ensemble.slice(-RUBRIQUES[n]));
  }
  ecrire(FICHIER, enObjet);
  return avant;
}
