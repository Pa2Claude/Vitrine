/**
 * Met Vitrine à jour depuis GitHub, juste avant de l'ouvrir : tous tes PC ont ainsi la même version.
 *
 * Rien ne bouge tant que tous les nouveaux fichiers ne sont pas arrivés et vérifiés. Sans Internet, ou au moindre doute,
 * la version de ce PC s'ouvre telle quelle. Le dossier « donnees » n'est pas concerné : la mise à jour y note seulement son passage.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { DONNEES, lire, RACINE } from './stockage.js';

const DEPOT = 'Pa2Claude/Vitrine';
const FICHE = 'miseajour.json'; // { version, date, quand }

/** Les seuls fichiers que la mise à jour a le droit de changer. */
export const PERMIS = /^(?:(?:serveur|site)(?:\/(?!\.{1,2}(?:\/|$))[\w. -]+)+|Ouvrir Vitrine\.cmd|LISEZ-MOI\.txt|package\.json)$/;
const INDISPENSABLES = ['serveur/serveur.js', 'serveur/miseajour.js', 'site/index.html', 'Ouvrir Vitrine.cmd'];

/** Numéro que Git donne à un fichier d'après son contenu. GitHub donne le même : on sait ce qui a changé, et si tout est bien arrivé. */
const numero = contenu => createHash('sha1').update(`blob ${contenu.length}\0`).update(contenu).digest('hex');

async function demander(adresse, delai = 8000) {
  const r = await fetch(adresse, { headers: { 'User-Agent': 'Vitrine', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(delai) });
  if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

const api = async suite => JSON.parse(await demander(`https://api.github.com/repos/${DEPOT}/${suite}`));
const existe = chemin => stat(chemin).then(() => true, () => false);

/** Un antivirus tient parfois un fichier quelques instants. */
async function remplacer(depuis, vers) {
  for (let n = 1; ; n++) {
    try {
      return await rename(depuis, vers);
    } catch (e) {
      if (n > 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await new Promise(r => setTimeout(r, 80 * n));
    }
  }
}

/** Télécharge des fichiers, six à la fois, et vérifie chacun. Au premier problème, on arrête tout. */
async function recevoir(fichiers, version, dossier) {
  const reste = [...fichiers];
  const suivant = async () => {
    for (let f = reste.shift(); f; f = reste.shift()) {
      const adresse = `https://raw.githubusercontent.com/${DEPOT}/${version}/${f.path.split('/').map(encodeURIComponent).join('/')}`;
      const contenu = await demander(adresse, 10_000 + Math.ceil((f.size ?? 0) / 100)); // de quoi finir même avec une connexion lente
      if (numero(contenu) !== f.sha) throw new Error(`${f.path} est mal arrivé`);
      const cible = path.join(dossier, f.path);
      await mkdir(path.dirname(cible), { recursive: true });
      await writeFile(cible, contenu);
    }
  };
  const finis = await Promise.allSettled(Array.from({ length: 6 }, () => suivant().catch(e => { reste.length = 0; throw e; })));
  const rate = finis.find(r => r.status === 'rejected');
  if (rate) throw rate.reason;
}

/** Rend vrai si quelque chose a changé. */
async function installer(version, racine, dire) {
  const { tree, truncated } = await api(`git/trees/${version}?recursive=1`);
  const voulus = new Map(tree.filter(f => f.type === 'blob' && f.mode !== '120000' && PERMIS.test(f.path)).map(f => [f.path, f]));
  if (truncated || INDISPENSABLES.some(nom => !voulus.has(nom))) throw new Error('la liste des fichiers est incomplète');

  const ici = nom => path.join(racine, nom);
  const actuels = [];
  for (const dossier of ['serveur', 'site']) {
    for (const nom of await readdir(ici(dossier), { recursive: true }).catch(() => [])) {
      if ((await stat(path.join(ici(dossier), nom))).isFile()) actuels.push(`${dossier}/${nom.replaceAll('\\', '/')}`);
    }
  }
  const enTrop = actuels.filter(nom => !voulus.has(nom));
  const nouveaux = [];
  for (const [nom, { sha }] of voulus) {
    const contenu = await readFile(ici(nom)).catch(() => null);
    if (!contenu || numero(contenu) !== sha) nouveaux.push(nom);
  }
  if (!nouveaux.length && !enTrop.length) return false;

  dire(' une nouvelle version arrive...');
  const travail = ici('mise-a-jour');
  await rm(travail, { recursive: true, force: true });
  const poses = [];
  try {
    // Tout arrive d'abord dans un dossier à part.
    await recevoir(nouveaux.map(nom => voulus.get(nom)), version, path.join(travail, 'apres'));
    // Puis chaque fichier prend sa place. Si l'un d'eux ne peut pas, tous les autres reviennent comme avant.
    for (const nom of [...nouveaux, ...enTrop]) {
      const avant = path.join(travail, 'avant', nom);
      await mkdir(path.dirname(avant), { recursive: true });
      poses.push({ nom, avant: await copyFile(ici(nom), avant).then(() => avant, () => null) });
      if (!voulus.has(nom)) await rm(ici(nom));
      else {
        await mkdir(path.dirname(ici(nom)), { recursive: true });
        await remplacer(path.join(travail, 'apres', nom), ici(nom));
      }
    }
  } catch (e) {
    for (const { nom, avant } of poses.reverse()) await (avant ? copyFile(avant, ici(nom)) : rm(ici(nom), { force: true })).catch(() => {});
    throw e;
  } finally {
    await rm(travail, { recursive: true, force: true }).catch(() => {});
  }
  return true;
}

/** Sur un PC normal : on compare avec GitHub, et on ne reçoit que ce qui a changé. */
async function parFichiers(racine, dire) {
  const ici = await lire(FICHE);
  const { sha: version, commit: { committer: { date } } } = await api('commits/main');
  if (!/^[\da-f]{40}$/.test(version)) throw new Error('réponse inattendue de GitHub');
  // Juste après une publication, GitHub annonce parfois encore la version d'avant : on ne revient jamais en arrière.
  if (ici?.version === version || ici?.date > date) return { ...ici, change: false };
  return { version, date, change: await installer(version, racine, dire) };
}

/** Sur le PC où Vitrine est fabriqué, Git s'en occupe : il refuse d'écraser un travail en cours. */
async function parGit(racine) {
  const git = async (...mots) => (await promisify(execFile)('git', ['-C', racine, ...mots], {
    timeout: 20_000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  })).stdout.trim();
  const avant = await git('rev-parse', 'HEAD');
  await git('pull', '--ff-only', '--quiet');
  const [version, date] = (await git('log', '-1', '--format=%H %cI')).split(' ');
  return { version, date, change: version !== avant };
}

export async function mettreAJour({ racine = RACINE, dire = texte => process.stdout.write(texte) } = {}) {
  dire("\n  Recherche d'une mise à jour...");
  try {
    const { change, ...fiche } = await (await existe(path.join(racine, '.git')) ? parGit(racine) : parFichiers(racine, dire));
    await mkdir(DONNEES, { recursive: true });
    await writeFile(path.join(DONNEES, FICHE), JSON.stringify({ ...fiche, quand: Date.now() }));
    dire(change ? " c'est fait.\n" : ' Vitrine est à jour.\n');
    return change;
  } catch (e) {
    dire(` impossible pour le moment.\n  J'ouvre la version de ce PC. (${(e.stderr || e.cause?.message || e.message).trim().split('\n')[0].slice(0, 160)})\n`);
    return null;
  }
}

/** Pour la page Réglages : où trouver Vitrine, la date de cette version, et quand elle a été vérifiée pour la dernière fois. */
export async function derniere() {
  const { date, quand } = await lire(FICHE) ?? {};
  return { page: `github.com/${DEPOT}`, date, quand };
}
