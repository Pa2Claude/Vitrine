/** Carnet de toutes les boutiques déjà croisées : il permet de les retrouver par leur nom, même sur Taobao. */
import { ecrire, lire } from './stockage.js';

const FICHIER = 'annuaire.json';
const GARDEES = 3000;

let boutiques = null; // Map « plateforme:id » → { plateforme, id, nom, logo, alias, vendeur }

async function charger() {
  if (boutiques) return boutiques;
  const garde = (await lire(FICHIER)) ?? [];
  boutiques ??= new Map(garde.map(b => [`${b.plateforme}:${b.id}`, b]));
  return boutiques;
}

export async function noter({ plateforme, id, nom, logo, vendeur }) {
  if (!id || !nom) return;
  const carnet = await charger();
  const cle = `${plateforme}:${id}`;
  const avant = carnet.get(cle) ?? {};
  const apres = { ...avant, plateforme, id: String(id), nom, logo: logo ?? avant.logo ?? null, vendeur: vendeur ?? avant.vendeur ?? null };
  if (JSON.stringify(avant) === JSON.stringify(apres)) return;
  carnet.delete(cle);
  carnet.set(cle, apres);
  while (carnet.size > GARDEES) carnet.delete(carnet.keys().next().value);
  ecrire(FICHIER, () => [...carnet.values()], 1500);
}

/** Nom et logo d'une boutique déjà croisée. */
export async function trouver(plateforme, id) {
  const b = (await charger()).get(`${plateforme}:${id}`);
  return b ? { plateforme, id: b.id, nom: b.nom, logo: b.logo ?? null } : null;
}

export async function parVendeur(plateforme, vendeur) {
  if (!vendeur) return null;
  for (const b of (await charger()).values()) if (b.plateforme === plateforme && b.vendeur === vendeur) return b;
  return null;
}

/** Tout le carnet, pour y chercher un nom. */
export const toutes = async () => [...(await charger()).values()];
