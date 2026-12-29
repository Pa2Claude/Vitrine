/** Lecteur de textes dans les images : il démarre à la première capture et s'arrête tout seul pour rendre la mémoire. */
import { Worker } from 'node:worker_threads';
import { ErreurSource } from './reseau.js';

const DELAI = 60_000;
const REPOS = 90_000;

let fil = null; // { travailleur, finir } : `finir` attend la réponse de l'image en cours
let repos = null;
let file = Promise.resolve(); // une image à la fois

function demarrer() {
  const f = { travailleur: new Worker(new URL('lecteur-fil.js', import.meta.url)), finir: null };
  const casser = e => {
    if (fil === f) fil = null;
    f.finir?.(e);
  };
  f.travailleur.on('message', ({ lignes, erreur }) => {
    if (lignes || erreur) f.finir?.(erreur && new Error(erreur), lignes); // Node peut envoyer ses propres messages
  });
  f.travailleur.on('error', casser);
  f.travailleur.on('exit', () => casser(new Error('le lecteur s’est arrêté')));
  return f;
}

/** Une image va sans doute arriver : le lecteur se prépare pendant que tu la choisis. */
export function preparer() {
  if (fil) return;
  fil = demarrer();
  repos = setTimeout(arreter, REPOS).unref();
}

export function arreter() {
  clearTimeout(repos);
  fil?.travailleur.terminate();
  fil = null;
}

async function lireMaintenant({ l, h, pixels }) {
  clearTimeout(repos);
  const f = fil ??= demarrer();
  let limite;
  try {
    return await new Promise((ok, non) => {
      f.finir = (e, lignes) => (e ? non(e) : ok(lignes));
      limite = setTimeout(() => non(new Error('trop long')), DELAI);
      f.travailleur.postMessage({ l, h, pixels }, [pixels.buffer]);
    });
  } catch (cause) {
    arreter(); // on repart avec un lecteur neuf la prochaine fois
    throw new ErreurSource("Je n'ai pas réussi à lire cette image. Réessaie, ou prends une capture plus nette.", { source: 'Lecteur', cause });
  } finally {
    f.finir = null;
    clearTimeout(limite);
    if (fil) repos = setTimeout(arreter, REPOS).unref();
  }
}

/** `image` : { l, h, pixels } avec trois octets (rouge, vert, bleu) par point. Rend les lignes : { texte, sur, x, y, l, h }. */
export function lireTextes(image) {
  const tour = file.then(() => lireMaintenant(image));
  file = tour.catch(() => {});
  return tour;
}
