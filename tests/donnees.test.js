/** Tes données : fichier abîmé, copies de chaque jour, boutiques seulement regardées. */
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, readdir, readFile, utimes, writeFile } from 'node:fs/promises';
import { donneesJetables } from './outils.js';

const donnees = await donneesJetables();
const ici = (...morceaux) => path.join(donnees.dossier, ...morceaux);
let maintenant = new Date(2026, 11, 1, 10).getTime();
mock.timers.enable({ apis: ['Date'], now: maintenant });
const demain = () => { maintenant += 24 * 3600_000; mock.timers.setTime(maintenant); };

const a = (id, titre = {}) => ({ plateforme: 'weidian', id, titre });
await mkdir(ici('sauvegardes'));
await writeFile(ici('perso.json'), '{"boutiques": {"weidian:1": {"plate'); // coupé au milieu : PC éteint d'un coup
await writeFile(ici('sauvegardes', '2026-11-29.json'), JSON.stringify({ favoris: { vieux: a('1') } }));
await writeFile(ici('sauvegardes', '2026-11-30.json'), JSON.stringify({ favoris: { bon: a('1'), abime: { id: 3 }, sansTitre: { plateforme: 'weidian', id: '2' } }, liste: 'n’importe quoi', reglages: { marge: 3 } }));
await writeFile(ici('sauvegardes', '2026-12-05.json'), '{ illisible');

const perso = await import('../serveur/lib/perso.js');
const sauvegardes = await import('../serveur/lib/sauvegardes.js');
const boutiques = await import('../serveur/lib/boutiques.js');
const { toutEnregistrer } = await import('../serveur/lib/stockage.js');
after(async () => { mock.timers.reset(); await toutEnregistrer(); await donnees.effacer(); });

test('Un fichier abîmé est remplacé par la dernière bonne copie, sans rien effacer', async () => {
  const d = await perso.tout();
  assert.deepEqual(Object.keys(d.favoris), ['bon'], 'un élément illisible est laissé de côté');
  assert.deepEqual([d.liste, d.reglages], [{}, { marge: 3 }]);
  assert.match(await readFile(ici('perso.json.abime'), 'utf8'), /"plate$/);
});

test('Une copie par jour, avant le premier changement, et vingt au plus', async () => {
  const jours = async () => (await readdir(ici('sauvegardes'))).filter(n => /^20(?:26-12|27).*\.json$/.test(n)).sort();
  await perso.modifier({ rubrique: 'favoris', cle: 'un', valeur: a('10') });
  await perso.modifier({ rubrique: 'favoris', cle: 'deux', valeur: a('11') });
  assert.deepEqual(Object.keys(JSON.parse(await readFile(ici('sauvegardes', '2026-12-01.json'), 'utf8')).favoris), ['bon']);
  demain();
  await perso.vider('favoris');
  assert.deepEqual(Object.keys(JSON.parse(await readFile(ici('sauvegardes', '2026-12-02.json'), 'utf8')).favoris), ['bon', 'un', 'deux'], 'tout effacer se rattrape');
  for (let i = 0; i < 30; i++) { demain(); await perso.modifier({ rubrique: 'reglages', cle: 'marge', valeur: i }); }
  const restantes = await jours();
  assert.equal(restantes.length, 20, restantes.join(' '));
  assert.equal(restantes.at(-1), '2027-01-01.json');
  assert.equal((await sauvegardes.toutes())[0].quand, new Date(2027, 0, 1).getTime());
});

test('Les données d’un autre PC s’ajoutent à celles-ci, et ça s’annule', async () => {
  await perso.vider('favoris');
  await perso.modifier({ rubrique: 'favoris', cle: 'ici', valeur: { ...a('1'), t: 20 } });
  await perso.modifier({ rubrique: 'favoris', cle: 'les-deux', valeur: { ...a('2'), t: 30, note: 'ancienne' } });
  const avant = await perso.reprendre({
    favoris: { 'les-deux': { ...a('2'), t: 30, note: 'nouvelle' }, 'la-bas': { ...a('3'), t: 10 }, abime: { id: 3 }, enorme: { ...a('4'), note: 'x'.repeat(9000) } },
    boutiques: { 'weidian:5': { plateforme: 'weidian', id: '5', nom: '松果' } }, autre: { x: 1 },
  });
  const d = await perso.tout();
  assert.deepEqual(Object.keys(d.favoris), ['la-bas', 'ici', 'les-deux'], 'rien ne disparaît, et les plus anciens restent en premier');
  assert.equal(d.favoris['les-deux'].note, 'nouvelle');
  assert.deepEqual(Object.keys(d.boutiques), ['weidian:5']);
  await perso.revenir(avant);
  assert.deepEqual([Object.keys((await perso.tout()).favoris), (await perso.tout()).boutiques], [['ici', 'les-deux'], {}]);
  for (const fichier of [null, 'texte', [], {}, { favoris: { abime: { id: 3 } } }, { autre: { a: 1 } }]) await assert.rejects(perso.reprendre(fichier), /ne vient pas de Vitrine/);
});

test('Les boutiques seulement regardées finissent par partir, jamais celles qui te servent', async () => {
  await mkdir(ici('boutiques'), { recursive: true });
  const nom = i => `weidian-${10000 + i}.json`;
  for (let i = 0; i < 160; i++) {
    await writeFile(ici('boutiques', nom(i)), '{}');
    await utimes(ici('boutiques', nom(i)), 1_700_000_000 + i, 1_700_000_000 + i); // la 0 est la plus ancienne
  }
  await writeFile(ici('boutiques', 'autre-chose.txt'), 'x');
  await boutiques.nettoyer([{ plateforme: 'weidian', id: '10002' }, null, undefined, { plateforme: '1688', id: '10003' }]);
  const restent = await readdir(ici('boutiques'));
  assert.deepEqual([0, 1, 2, 3, 8, 9, 10, 159].map(i => restent.includes(nom(i))), [false, false, true, false, false, false, true, true]);
  assert.ok(restent.includes('autre-chose.txt'));
});
