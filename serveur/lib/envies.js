/** La wishlist : ce qui a changé chez le vendeur depuis que tu as ajouté un article. */
import * as boutiques from './boutiques.js';
import * as perso from './perso.js';

/** Relire les boutiques à chaque visite serait trop : seulement celles qui datent, et pas trop à la fois. */
const VIEILLE = 6 * 3600_000;
const RELUES_MAX = 12;

/**
 * Enregistre une envie avec son `repere` : le prix affiché dans la boutique au moment où tu l'ajoutes.
 * C'est lui qu'on compare ensuite, car le prix de ta taille n'est pas toujours celui de la liste.
 */
export async function noter(cle, envie) {
  const avant = (await perso.tout()).liste[cle];
  const repere = envie.repere ?? (avant?.t === envie.t ? avant?.repere : null) ?? (await boutiques.situer(envie))?.prix;
  return perso.modifier({ rubrique: 'liste', cle, valeur: repere ? { ...envie, repere } : envie });
}

async function etat(cle, a) {
  const ici = await boutiques.situer(a);
  if (!ici) return null;
  if (!a.repere && ici.prix) await perso.completer('liste', cle, { repere: ici.prix });
  const avant = boutiques.aBouge(a.plateforme, a.repere, ici.prix) ? a.repere : null;
  // `pareil` : le prix que tu as noté est celui de la liste, donc le nouveau prix de la liste est aussi le sien.
  return { stock: ici.stock ?? null, disparu: !!ici.disparu, prix: ici.prix ?? null, avant, pareil: !!avant && !boutiques.aBouge(a.plateforme, a.repere, a.prix) };
}

/** Envoie ce qu'on sait déjà, une boutique après l'autre, puis la même chose pour les boutiques relues. */
export async function suivre(emettre, ouverte = () => true) {
  const parBoutique = new Map();
  for (const [cle, a] of Object.entries((await perso.tout()).liste)) {
    if (a?.achete || !boutiques.lisible(a?.boutique)) continue;
    const ici = `${a.boutique.plateforme}:${a.boutique.id}`;
    if (!parBoutique.has(ici)) parBoutique.set(ici, { boutique: a.boutique, cles: [] });
    parBoutique.get(ici).cles.push(cle);
  }
  const envoyer = async ({ cles }) => {
    const { liste } = await perso.tout();
    const etats = {};
    for (const cle of cles) if (liste[cle]) etats[cle] = await etat(cle, liste[cle]);
    emettre({ e: 'envies', etats });
  };
  for (const groupe of parBoutique.values()) await envoyer(groupe);

  const aRelire = [...parBoutique.values()].slice(0, RELUES_MAX);
  const relire = async () => {
    for (let g = aRelire.shift(); g && ouverte(); g = aRelire.shift()) {
      if (await boutiques.relireSiVieille(g.boutique.plateforme, g.boutique.id, VIEILLE)) await envoyer(g);
    }
  };
  await Promise.all([relire(), relire()]);
  emettre({ e: 'fin' });
}
