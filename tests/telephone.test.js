/** Les clés des téléphones dans le temps : QR code périmé, ancienne clé, trop de téléphones. */
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { donneesJetables, portLibre } from './outils.js';

const donnees = await donneesJetables();
process.env.VITRINE_IP = '127.0.0.2';
const ANCIENNE = 'AbCdEfGhIjKlMnOp';
await writeFile(path.join(donnees.dossier, 'telephone.json'), JSON.stringify({ actif: false, cle: ANCIENNE }));
const telephone = await import('../serveur/lib/telephone.js');
const { toutEnregistrer } = await import('../serveur/lib/stockage.js');
let maintenant = Date.UTC(2026, 11, 29, 12);
mock.timers.enable({ apis: ['Date'], now: maintenant });
const avancer = minutes => { maintenant += minutes * 60_000; mock.timers.setTime(maintenant); };
after(async () => { await telephone.desactiver(); mock.timers.reset(); await toutEnregistrer(); await donnees.effacer(); });

const PORT = await portLibre();
const visite = ({ cle, temoin, ip = '192.168.1.40', appareil = 'iPhone' } = {}) => telephone.laisserEntrer(
  { headers: { 'user-agent': appareil, ...(temoin && { cookie: `autre=1; vitrine_cle=${temoin}` }) }, socket: { remoteAddress: ip } },
  new URL('http://192.168.1.2/' + (cle ? `?cle=${cle}` : '')));
const code = async () => new URL((await telephone.etat()).url).searchParams.get('cle');

test('Un téléphone relié avant la mise à jour entre toujours, et devient reconnaissable', async () => {
  const t = await telephone.activer(() => {}, PORT);
  assert.deepEqual(t.telephones.map(({ nom, vu }) => [nom, vu]), [['Téléphone', 0]]);
  assert.deepEqual(visite({ temoin: ANCIENNE }), { cle: ANCIENNE, retenir: false });
  assert.deepEqual(visite({ cle: ANCIENNE }), { cle: ANCIENNE, retenir: true }, 'par l’icône de l’écran d’accueil aussi');
  assert.deepEqual((await telephone.etat()).telephones.map(({ nom, vu }) => [nom, vu]), [['iPhone', maintenant]]);
});

test('Le QR code affiché marche toujours, puis se périme', async () => {
  const premier = await code();
  avancer(7);
  assert.equal(await code(), premier);
  assert.ok(visite({ cle: premier }));
  avancer(1.5);
  const second = await code();
  assert.notEqual(second, premier, 'il change avant la fin, pour que tu aies le temps de le scanner');
  assert.equal(visite({ cle: premier }), null);
  avancer(9.9);
  assert.ok(visite({ cle: second }));
  avancer(0.2);
  assert.equal(visite({ cle: second }), null);
});

test('Un téléphone déjà relié qui scanne de nouveau garde sa clé', async () => {
  const { cle } = visite({ cle: await code() });
  const avant = (await telephone.etat()).telephones.length;
  assert.deepEqual(visite({ cle: await code(), temoin: cle }), { cle, retenir: true });
  assert.deepEqual(visite({ cle: 'perime', temoin: cle }), { cle, retenir: true }, 'même avec un vieux QR code');
  assert.equal((await telephone.etat()).telephones.length, avant);
});

test('Une adresse d’Internet n’entre jamais, même avec une bonne clé', async () => {
  const { cle } = visite({ cle: await code() });
  for (const ip of ['8.8.8.8', '172.32.0.1', '192.169.1.1', '::ffff:93.184.216.34', '2001:db8::1', '']) assert.equal(visite({ temoin: cle, ip }), null, String(ip));
  for (const ip of ['192.168.0.12', '10.1.2.3', '172.16.0.9', '::ffff:192.168.1.7']) assert.ok(visite({ temoin: cle, ip }), ip);
});

test('Au onzième téléphone, celui qui n’est pas venu depuis le plus longtemps laisse sa place', async () => {
  const cles = [];
  for (let i = 0; i < 10; i++) { avancer(2); cles.push(visite({ cle: await code(), appareil: 'Android' }).cle); }
  avancer(2);
  assert.ok(visite({ temoin: cles[0] }), 'il vient de repasser');
  avancer(2);
  visite({ cle: await code() });
  assert.equal((await telephone.etat()).telephones.length, 10);
  assert.ok(visite({ temoin: cles[0] }));
  assert.equal(visite({ temoin: cles[1] }), null);
});
