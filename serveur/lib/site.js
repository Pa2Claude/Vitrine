/**
 * Les fichiers du site, lus une seule fois au démarrage puis gardés en mémoire.
 * Une adresse demandée ne sert donc jamais à ouvrir un fichier du disque : ce qui n'est pas dans cette liste n'existe pas.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { RACINE } from './stockage.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};
const empreinte = contenu => createHash('sha256').update(contenu).digest('base64url').slice(0, 12);

/**
 * Chaque version du site a ses propres adresses (« /v-AbC123/js/app.js ») : ton navigateur garde les fichiers sans jamais les
 * redemander, et les reprend tous le jour où le site change.
 */
export async function lireSite(dossier = path.join(RACINE, 'site')) {
  const noms = (await readdir(dossier, { recursive: true })).filter(n => TYPES[path.extname(n)]).sort();
  const fichiers = new Map(await Promise.all(noms.map(async nom => {
    const corps = await readFile(path.join(dossier, nom));
    return ['/' + nom.replaceAll('\\', '/'), { type: TYPES[path.extname(nom)], corps, etiquette: `"${empreinte(corps)}"` }];
  })));
  const version = empreinte([...fichiers].map(([nom, f]) => nom + f.etiquette).join());

  // Le navigateur découvre d'habitude les morceaux du programme un par un. Ici, la page les annonce tous dès le début.
  const accueil = fichiers.get('/index.html');
  const page = accueil.corps.toString('utf8').replace(/(?<=(?:src|href)="\/)(?=js\/|icones\/|style\.css)/g, `v-${version}/`);
  const modules = [...fichiers.keys()].filter(nom => nom.endsWith('.js') && !page.includes(`${nom}"`));
  accueil.corps = Buffer.from(page.replace('</head>', modules.map(nom => `  <link rel="modulepreload" href="/v-${version}${nom}">\n`).join('') + '</head>'));
  accueil.etiquette = `"${empreinte(accueil.corps)}"`;

  return {
    version,
    /** Le fichier qui répond à une adresse, ou `null`. Une adresse sans extension est une page : elles partagent toutes index.html. */
    trouver(chemin) {
      const [, sienne, nom] = chemin.match(/^\/v-([\w-]{12})(\/.+)$/) ?? [null, null, path.posix.extname(chemin) ? chemin : '/index.html'];
      const f = fichiers.get(nom);
      return f ? { ...f, fige: sienne === version } : null;
    },
  };
}
