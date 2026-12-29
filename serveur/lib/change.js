/** Taux de change yuan → euro, publié chaque jour ouvré. Gardé sur le disque pour marcher même en cas de panne. */
import { demanderJson } from './reseau.js';
import { ecrire, lire } from './stockage.js';

const DUREE = 6 * 3600_000;
let connu = null; // { eur, date, lu }
let enCours = null;

/** Un yuan vaut entre 5 et 40 centimes : toute autre valeur est une erreur de la source. */
const plausible = eur => Number.isFinite(eur) && eur > 0.05 && eur < 0.4;

async function depuisFrankfurter() {
  const j = await demanderJson('https://api.frankfurter.dev/v1/latest?base=CNY&symbols=EUR', { source: 'Frankfurter', delai: 8000, essais: 1 });
  return { eur: j?.rates?.EUR, date: j?.date };
}

async function depuisErApi() {
  const j = await demanderJson('https://open.er-api.com/v6/latest/CNY', { source: 'ExchangeRate-API', delai: 8000, essais: 1 });
  return { eur: j?.rates?.EUR, date: new Date(j?.time_last_update_unix * 1000).toISOString().slice(0, 10) };
}

async function rafraichir() {
  for (const source of [depuisFrankfurter, depuisErApi]) {
    try {
      const { eur, date } = await source();
      if (!plausible(eur)) continue;
      connu = { eur, date, lu: Date.now() };
      ecrire('taux.json', () => connu);
      return connu;
    } catch { /* on essaie la source suivante */ }
  }
  return connu;
}

/** @returns {Promise<{eur: number, date: string} | null>} `null` si aucun taux n'a jamais pu être lu. */
export async function taux() {
  if (!connu) {
    const garde = await lire('taux.json');
    if (plausible(garde?.eur)) connu ??= garde;
  }
  if (connu && Date.now() - connu.lu < DUREE) return connu;
  enCours ??= rafraichir().finally(() => { enCours = null; });
  // Un taux d'hier suffit pour afficher tout de suite ; le nouveau servira la prochaine fois.
  return connu ?? enCours;
}
