/** Vérifie de temps en temps si Kakobuy laisse ouvrir ses fiches d'articles depuis cette connexion. */
import { demander } from './reseau.js';
import { ecrire, lire } from './stockage.js';

const FICHIER = 'kakobuy.json';
const DUREE = 30 * 60_000;
const APRES_ECHEC = 2 * 60_000;
const ESSAI = 'https://www.kakobuy.com/item/details?url=' + encodeURIComponent('https://weidian.com/item.html?itemID=7800000000');

let connu = null; // { bloque, lu }, gardé sur le disque : on sait à quoi s'attendre dès le démarrage suivant
let attendre = 0; // après un échec, on ne réessaie pas avant cette heure-là
let enCours = null;

async function verifier() {
  try {
    const { statut } = await demander(ESSAI, { source: 'Kakobuy', delai: 10_000, essais: 1 });
    // 451 = « indisponible pour des raisons légales ». Les autres codes ne prouvent pas que la fiche est bloquée.
    connu = { bloque: statut === 451, lu: Date.now() };
    ecrire(FICHIER, () => connu);
  } catch {
    // Pas de réponse : on garde ce qu'on savait et on réessaie bientôt.
    attendre = Date.now() + APRES_ECHEC;
  }
}

/**
 * Attend au plus `patience` ms : la page ne doit pas être ralentie par cette vérification.
 * Dans le doute, la fiche est considérée comme bloquée : le bouton ouvre alors l'accueil de Kakobuy, qui marche toujours.
 */
export async function etatKakobuy({ patience = 2500 } = {}) {
  connu ??= await lire(FICHIER);
  if (Date.now() - (connu?.lu ?? 0) > DUREE && Date.now() > attendre) {
    enCours ??= verifier().finally(() => { enCours = null; });
    if (!connu) await Promise.race([enCours, new Promise(r => setTimeout(r, patience))]);
  }
  return { bloque: connu?.bloque ?? true };
}
