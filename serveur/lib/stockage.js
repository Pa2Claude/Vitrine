/** Ce que le site garde : en mémoire (vite oublié) et sur le disque, dans le dossier « donnees ». */
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DONNEES = path.resolve(process.env.VITRINE_DONNEES || path.join(RACINE, 'donnees'));

const chemin = nom => path.join(DONNEES, nom);

/** Lit un fichier JSON du dossier « donnees ». Un fichier absent ou abîmé donne la valeur par défaut. */
export async function lire(nom, defaut = null) {
  let texte;
  try {
    texte = await readFile(chemin(nom), 'utf8');
  } catch {
    return defaut;
  }
  try {
    return JSON.parse(texte);
  } catch {
    // On garde le fichier abîmé de côté plutôt que de l'écraser.
    await rename(chemin(nom), chemin(nom) + '.abime').catch(() => {});
    return defaut;
  }
}

/** Les fichiers d'un dossier de « donnees », du plus récent au plus ancien. */
export async function lister(dossier) {
  const noms = await readdir(chemin(dossier)).catch(() => []);
  const fichiers = await Promise.all(noms.map(async nom => ({ nom, date: (await stat(path.join(chemin(dossier), nom)).catch(() => null))?.mtimeMs ?? 0 })));
  return fichiers.sort((a, b) => b.date - a.date);
}

export const effacer = nom => rm(chemin(nom), { force: true }).catch(() => {});

const enAttente = new Map(); // nom → { fabriquer, minuterie }
const enCours = new Map(); // nom → Promise

async function ecrireMaintenant(nom, fabriquer) {
  const cible = chemin(nom);
  const brouillon = `${cible}.${process.pid}.tmp`;
  await mkdir(path.dirname(cible), { recursive: true });
  await writeFile(brouillon, JSON.stringify(fabriquer()), 'utf8');
  // Sous Windows, un antivirus peut tenir le fichier quelques instants.
  for (let n = 0; ; n++) {
    try {
      return await rename(brouillon, cible);
    } catch (e) {
      if (n >= 5) {
        await rm(brouillon, { force: true });
        throw e;
      }
      await new Promise(r => setTimeout(r, 60 * (n + 1)));
    }
  }
}

function lancer(nom, fabriquer) {
  const suite = (enCours.get(nom) ?? Promise.resolve())
    .then(() => ecrireMaintenant(nom, fabriquer))
    .catch(e => console.error(`Impossible d'enregistrer ${nom} : ${e.message}`));
  enCours.set(nom, suite);
  suite.finally(() => { if (enCours.get(nom) === suite) enCours.delete(nom); });
  return suite;
}

/** Enregistre tout de suite, et attend que ce soit fait. */
export const ecrireSansAttendre = (nom, valeur) => lancer(nom, () => valeur);

/** Enregistre un peu plus tard, en regroupant les écritures rapprochées. */
export function ecrire(nom, fabriquer, delai = 400) {
  clearTimeout(enAttente.get(nom)?.minuterie);
  const minuterie = setTimeout(() => {
    enAttente.delete(nom);
    lancer(nom, fabriquer);
  }, delai);
  enAttente.set(nom, { fabriquer, minuterie });
}

/** À appeler avant de quitter, pour ne rien perdre. */
export async function toutEnregistrer() {
  for (const [nom, { fabriquer, minuterie }] of enAttente) {
    clearTimeout(minuterie);
    enAttente.delete(nom);
    lancer(nom, fabriquer);
  }
  await Promise.all(enCours.values());
}

/** Mémoire à durée limitée. Deux demandes identiques en même temps partagent la même réponse. */
export class Memoire {
  #cases = new Map();

  constructor({ duree, max = 300 }) {
    this.duree = duree;
    this.max = max;
  }

  obtenir(cle, fabriquer, { frais = false } = {}) {
    const c = this.#cases.get(cle);
    if (c && (c.enCours || (!frais && Date.now() - c.date < this.duree))) return c.promesse;
    const promesse = Promise.resolve().then(fabriquer);
    const nouvelle = { promesse, date: Date.now(), enCours: true };
    this.#cases.delete(cle);
    this.#cases.set(cle, nouvelle);
    if (this.#cases.size > this.max) this.#cases.delete(this.#cases.keys().next().value);
    promesse.then(
      () => { nouvelle.enCours = false; nouvelle.date = Date.now(); },
      () => { if (this.#cases.get(cle) === nouvelle) this.#cases.delete(cle); },
    );
    return promesse;
  }
}
