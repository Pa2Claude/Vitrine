/** La mise à jour au lancement, avec un faux GitHub : elle change le programme, jamais tes données, et rien du tout au moindre doute. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { donneesJetables, json } from './outils.js';

const donnees = await donneesJetables();
const { derniere, mettreAJour, PERMIS } = await import('../serveur/lib/miseajour.js');
const vraiFetch = globalThis.fetch;
let racine;
after(async () => { globalThis.fetch = vraiFetch; await donnees.effacer(); await rm(racine, { recursive: true, force: true }); });

const ANCIENS = {
  'Ouvrir Vitrine.cmd': '@echo off', 'package.json': '{}', 'serveur/serveur.js': 'vieux serveur', 'serveur/miseajour.js': 'mise à jour', 'serveur/lib/parti.js': 'ne sert plus',
  'site/index.html': '<title>Vitrine</title>', 'site/js/app.js': 'vieille page', 'donnees/perso.json': '{"favoris":{}}', 'node/node.exe': 'programme', 'mes notes.txt': 'à moi',
};
const { 'serveur/lib/parti.js': _, 'donnees/perso.json': __, 'node/node.exe': ___, 'mes notes.txt': ____, ...COMMUNS } = ANCIENS;
const NOUVEAUX = { ...COMMUNS, 'Ouvrir Vitrine.cmd': '@echo off\r\nrem nouveau', 'serveur/serveur.js': 'nouveau serveur', 'site/js/app.js': 'nouvelle page', 'site/icones/neuve image.svg': '<svg/>' };

beforeEach(async () => {
  if (racine) await rm(racine, { recursive: true, force: true });
  await rm(path.join(donnees.dossier, 'miseajour.json'), { force: true });
  racine = await mkdtemp(path.join(os.tmpdir(), 'vitrine-maj-'));
  for (const [nom, contenu] of Object.entries(ANCIENS)) {
    await mkdir(path.dirname(path.join(racine, nom)), { recursive: true });
    await writeFile(path.join(racine, nom), contenu);
  }
});

/** Tous les fichiers du dossier, avec leur contenu. */
async function relire() {
  const noms = [];
  for (const nom of await readdir(racine, { recursive: true })) if ((await stat(path.join(racine, nom))).isFile()) noms.push(nom.replaceAll('\\', '/'));
  return Object.fromEntries(await Promise.all(noms.sort().map(async nom => [nom, await readFile(path.join(racine, nom), 'utf8')])));
}
const range = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

const numero = texte => createHash('sha1').update(`blob ${Buffer.byteLength(texte)}\0${texte}`).digest('hex');
/** `fichiers` : ce qui est publié. `servir` peut remplacer le contenu envoyé pour un fichier. */
function publier(fichiers, { version = 'a'.repeat(40), date = '2026-12-29T12:00:00Z', servir = {}, liste = [] } = {}) {
  const demandes = [];
  globalThis.fetch = async adresse => {
    demandes.push(adresse);
    const { host, pathname, search } = new URL(adresse);
    if (host === 'api.github.com' && pathname === '/repos/Pa2Claude/Vitrine/commits/main') return json({ sha: version, commit: { committer: { date } } });
    if (host === 'api.github.com' && pathname + search === `/repos/Pa2Claude/Vitrine/git/trees/${version}?recursive=1`) {
      return json({ truncated: false, tree: [...Object.entries(fichiers).map(([nom, texte]) => ({ path: nom, type: 'blob', mode: '100644', sha: numero(texte), size: Buffer.byteLength(texte) })), ...liste] });
    }
    const nom = host === 'raw.githubusercontent.com' && decodeURIComponent(pathname.replace(`/Pa2Claude/Vitrine/${version}/`, ''));
    return nom in fichiers ? new Response(servir[nom] ?? fichiers[nom]) : new Response('', { status: 404 });
  };
  return demandes;
}
const lancer = async () => { let dit = ''; const change = await mettreAJour({ racine, dire: t => { dit += t; } }); return { change, dit }; };

test('Seuls les fichiers qui ont changé arrivent, et tes affaires ne bougent pas', async () => {
  const demandes = publier({ ...NOUVEAUX, 'README.md': '#', 'tests/a.test.js': 'x' });
  const { change, dit } = await lancer();
  assert.equal(change, true, dit);
  assert.deepEqual(await relire(), range({ ...NOUVEAUX, 'donnees/perso.json': ANCIENS['donnees/perso.json'], 'node/node.exe': 'programme', 'mes notes.txt': 'à moi' }));
  assert.equal(demandes.length, 6, 'la version, la liste, puis quatre fichiers');
  assert.deepEqual([(await derniere()).page, (await derniere()).date], ['github.com/Pa2Claude/Vitrine', '2026-12-29T12:00:00Z']);

  const ensuite = publier(NOUVEAUX);
  assert.deepEqual([(await lancer()).change, ensuite.length], [false, 1], 'la même version ne se télécharge pas deux fois');

  publier(COMMUNS, { version: 'b'.repeat(40), date: '2026-12-29T11:59:59Z' });
  assert.equal((await lancer()).change, false, 'GitHub annonce encore la version d’avant : on ne revient pas en arrière');
  publier(COMMUNS, { version: 'c'.repeat(40), date: '2026-12-29T12:00:01Z' });
  assert.equal((await lancer()).change, true, 'une version plus récente arrive, même si elle retire quelque chose');
});

test('Sans Internet, si GitHub est en panne ou si un fichier arrive abîmé, rien ne change', async () => {
  const pannes = {
    'sans Internet': () => { globalThis.fetch = async () => { throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND api.github.com') }); }; },
    'GitHub en panne': () => { globalThis.fetch = async () => new Response('', { status: 503 }); },
    'trop de demandes': () => { globalThis.fetch = async () => json({ message: 'rate limit' }, 403); },
    'réponse illisible': () => { globalThis.fetch = async () => new Response('<html>portail du Wi-Fi</html>'); },
    'fichier abîmé': () => publier(NOUVEAUX, { servir: { 'site/js/app.js': 'nouvelle pa' } }),
    'liste incomplète': () => publier({ 'site/js/app.js': 'nouvelle page' }),
  };
  for (const [nom, casser] of Object.entries(pannes)) {
    casser();
    const { change, dit } = await lancer();
    assert.equal(change, null, nom);
    assert.match(dit, /J'ouvre la version de ce PC/, nom);
    assert.deepEqual(await relire(), range(ANCIENS), nom);
    assert.equal((await derniere()).date, undefined, nom);
  }
});

test('Si un fichier ne peut pas prendre sa place, tous les autres reviennent comme avant', { timeout: 20_000 }, async () => {
  await mkdir(path.join(racine, 'site/icones/neuve image.svg/occupe'), { recursive: true }); // un dossier porte déjà ce nom
  publier(NOUVEAUX);
  assert.equal((await lancer()).change, null);
  assert.deepEqual(await relire(), range(ANCIENS));
});

test('Une liste piégée ne peut rien écrire ailleurs que dans le programme', async () => {
  const pieges = ['../dehors.txt', 'site/../../dehors.txt', 'site/../donnees/perso.json', 'donnees/perso.json', 'node/node.exe', '/etc/hosts', 'C:/Windows/x', 'site\\..\\x', 'serveur', 'site/', 'autre.cmd', 'site/a:b', 'mise-a-jour/x'];
  const demandes = publier(NOUVEAUX, { liste: [...pieges.map(p => ({ path: p, type: 'blob', mode: '100644', sha: '0'.repeat(40) })), { path: 'site/lien.js', type: 'blob', mode: '120000', sha: '0'.repeat(40) }] });
  assert.equal((await lancer()).change, true);
  assert.equal(demandes.length, 6, 'aucun fichier piégé n’est demandé');
  assert.equal((await relire())['donnees/perso.json'], ANCIENS['donnees/perso.json']);
});

test('Tous les fichiers de Vitrine peuvent être mis à jour', async () => {
  const vitrine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const dossier of ['serveur', 'site']) {
    for (const nom of await readdir(path.join(vitrine, dossier), { recursive: true })) assert.match(`${dossier}/${nom.replaceAll('\\', '/')}`, PERMIS);
  }
});
