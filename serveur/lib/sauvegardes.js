/** Une copie de tes données par jour, dans « donnees/sauvegardes », pour pouvoir revenir en arrière. */
import { ecrireSansAttendre, effacer, lire, lister } from './stockage.js';

const DOSSIER = 'sauvegardes';
const GARDEES = 20;
/** « 2026-12-29.json » pour la copie du jour, « 2026-12-29-154310.json » pour celle faite juste avant un retour en arrière. */
const NOM = /^(\d{4}-\d{2}-\d{2})(?:-(\d{2})(\d{2})(\d{2}))?\.json$/;

const deux = n => String(n).padStart(2, '0');
const jour = d => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const quand = nom => { const [, date, h = '00', m = '00', s = '00'] = nom.match(NOM); return new Date(`${date}T${h}:${m}:${s}`).getTime(); };

const noms = async () => (await lister(DOSSIER)).map(f => f.nom).filter(n => NOM.test(n)).sort().reverse();

async function garder(nom, donnees) {
  await ecrireSansAttendre(`${DOSSIER}/${nom}`, donnees);
  for (const ancien of (await noms()).slice(GARDEES)) await effacer(`${DOSSIER}/${ancien}`);
}

let faite = ''; // le dernier jour où la copie a été vérifiée
/** À appeler avant chaque changement : la première fois de la journée, on garde les données telles qu'elles étaient. */
export async function copierUneFoisParJour(donnees) {
  const aujourdhui = jour(new Date());
  if (faite === aujourdhui) return;
  faite = aujourdhui;
  if (!(await noms()).some(n => n.startsWith(aujourdhui))) await garder(`${aujourdhui}.json`, donnees);
}

/** Garde les données juste avant un retour en arrière, et rend le nom de cette copie : elle sert à annuler. */
export async function copierMaintenant(donnees) {
  const d = new Date();
  const nom = `${jour(d)}-${deux(d.getHours())}${deux(d.getMinutes())}${deux(d.getSeconds())}.json`;
  await garder(nom, donnees);
  return nom;
}

export const relire = async nom => (NOM.test(nom ?? '') ? lire(`${DOSSIER}/${nom}`) : null);

/** Toutes les copies, de la plus récente à la plus ancienne, avec ce qu'elles contiennent. */
export async function toutes() {
  const copies = await Promise.all((await noms()).map(async nom => {
    const d = await relire(nom);
    const combien = rubrique => Object.keys(d?.[rubrique] ?? {}).length;
    return d && { nom, quand: quand(nom), avantRetour: nom.length > 15, boutiques: combien('boutiques'), favoris: combien('favoris'), liste: combien('liste') };
  }));
  return copies.filter(Boolean);
}

export async function laPlusRecente() {
  for (const nom of await noms()) {
    const d = await relire(nom);
    if (d) return d;
  }
  return null;
}
