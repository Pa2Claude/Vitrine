/** Le vrai serveur, lancé à part : pages, protections et accès depuis l'iPhone. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { captureDeTest, donneesJetables, portLibre } from './outils.js';

const PC = '127.0.0.1';
const PORT = await portLibre();
const IPHONE = '127.0.0.2'; // joue le rôle de l'adresse Wi-Fi du PC : toute demande qui y arrive vient « d'ailleurs »
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const donnees = await donneesJetables();
const VENDEURS = { 'weidian:1700000000': { plateforme: 'weidian', id: '1700000000', nom: '松果weidian', t: 1 }, 'taobao:200000000': { plateforme: 'taobao', id: '200000000', nom: 'KZ的店', t: 2 } };
await writeFile(path.join(donnees.dossier, 'perso.json'), JSON.stringify({ boutiques: VENDEURS }));
let serveur;

function demander(chemin, { hote = PC, methode = 'GET', entetes = {}, corps, octets } = {}) {
  return new Promise((ok, non) => {
    const r = http.request({ host: hote, port: PORT, path: chemin, method: methode, headers: { Host: hote === PC ? `localhost:${PORT}` : `${hote}:${PORT}`, ...entetes } }, rep => {
      const morceaux = [];
      rep.on('data', d => morceaux.push(d)).on('end', () => {
        const recu = Buffer.concat(morceaux);
        const texte = (rep.headers['content-encoding'] === 'gzip' ? gunzipSync(recu) : recu).toString('utf8');
        ok({ statut: rep.statusCode, entetes: rep.headers, poids: recu.length, texte, json: () => JSON.parse(texte) });
      });
    });
    r.on('error', non);
    const envoi = octets ?? Buffer.from(corps === undefined ? '' : JSON.stringify(corps));
    r.setHeader('Content-Length', envoi.length);
    r.end(envoi);
  });
}
const poster = (chemin, corps, options = {}) => demander(chemin, { methode: 'POST', corps, ...options, entetes: { 'X-Vitrine': '1', ...options.entetes } });

before(async () => {
  // Le taux et l'état de Kakobuy sont déjà connus : le test n'attend pas Internet.
  await writeFile(path.join(donnees.dossier, 'taux.json'), JSON.stringify({ eur: 0.14, date: '2026-12-28', lu: Date.now() }));
  await writeFile(path.join(donnees.dossier, 'kakobuy.json'), JSON.stringify({ bloque: false, lu: Date.now() }));
  serveur = spawn(process.execPath, ['serveur/serveur.js'], { cwd: racine, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), VITRINE_IP: IPHONE } });
  for (let n = 0; ; n++) {
    try { if ((await demander('/api/pouls')).json().app === 'vitrine') return; } catch (e) { if (n > 60) throw e; }
    await new Promise(r => setTimeout(r, 100));
  }
});
after(async () => {
  serveur.kill();
  await new Promise(r => { if (serveur.exitCode !== null || serveur.signalCode) r(); else serveur.once('exit', r); });
  await donnees.effacer();
});

test('Les pages s’ouvrent, y compris par une adresse directe', async () => {
  for (const chemin of ['/', '/boutique/taobao/200000000', '/chercher?q=KZ%E7%9A%84%E5%BA%97', '/reglages']) {
    const r = await demander(chemin);
    assert.equal(r.statut, 200, chemin);
    assert.match(r.texte, /<title>Vitrine<\/title>/);
    assert.match(r.entetes['content-security-policy'], /default-src 'none'; script-src 'self'; style-src 'self';/);
  }
});

test('Le navigateur garde les fichiers du site, et les reprend quand le site change', async () => {
  const { texte: page } = await demander('/');
  const { version } = (await demander('/api/depart')).json();
  const fichiers = [...page.matchAll(/(?:src|href)="(\/v-[^"]+)"/g)].map(m => m[1]);
  assert.ok(fichiers.length > 30, 'tout le programme est annoncé dès le début');
  assert.equal(new Set(fichiers).size, fichiers.length, 'une seule fois chacun');
  for (const f of fichiers) {
    assert.ok(f.startsWith(`/v-${version}/`), f);
    const r = await demander(f);
    assert.equal(r.statut, 200, f);
    assert.match(r.entetes['cache-control'], /immutable/);
  }
  const direct = await demander('/style.css');
  assert.equal(direct.entetes['cache-control'], 'no-cache');
  assert.equal((await demander('/style.css', { entetes: { 'If-None-Match': direct.entetes.etag } })).statut, 304);
  const ancien = await demander('/v-AAAAAAAAAAAA/style.css');
  assert.deepEqual([ancien.statut, ancien.entetes['cache-control']], [200, 'no-cache'], 'l’adresse d’une ancienne version donne le fichier actuel, sans le figer');
});

test('Aucun fichier hors du site n’est servi', async () => {
  for (const chemin of ['/..%2fpackage.json', '/js/..%2f..%2fpackage.json', '/..%5cserveur%5cserveur.js', '/%2e%2e/tests/outils.js', '/donnees/perso.json', '/js/absent.js', '/%00.js', '/v-AAAAAAAAAAAA/../../package.json', '/v-AAAAAAAAAAAA//etc/hosts.js', '/LISEZ-MOI.txt', '/js/../serveur/serveur.js']) {
    const r = await demander(chemin);
    assert.ok(r.statut >= 400, `${chemin} → ${r.statut}`);
    assert.ok(!r.texte.includes('import '), chemin);
  }
});

test('Un autre site ouvert dans ton navigateur ne peut pas interroger Vitrine', async () => {
  assert.equal((await demander('/api/depart', { entetes: { 'Sec-Fetch-Site': 'cross-site' } })).statut, 403);
  assert.equal((await demander('/api/recherche?q=x', { entetes: { 'Sec-Fetch-Site': 'same-site' } })).statut, 403);
  assert.equal((await demander('/chercher?q=x', { entetes: { 'Sec-Fetch-Site': 'cross-site' } })).statut, 200, 'le bouton de favoris doit pouvoir ouvrir une page');
  assert.equal((await demander('/', { entetes: { Host: 'pirate.example' } })).statut, 421);
  assert.equal((await demander('/api/perso', { methode: 'POST', corps: { vider: 'favoris' } })).statut, 403);
  assert.equal((await demander('/', { methode: 'PUT' })).statut, 405);
});

test('Tes données sont enregistrées, et les demandes bizarres refusées', async () => {
  const cle = 'weidian:7800000000';
  assert.deepEqual((await poster('/api/perso', { rubrique: 'favoris', cle, valeur: { plateforme: 'weidian', id: '7800000000', titre: { zh: '牛仔裤' } } })).json(), { ok: true });
  const depart = (await demander('/api/depart')).json();
  assert.deepEqual(Object.keys(depart.perso.favoris), [cle]);
  assert.equal(depart.taux.eur, 0.14);
  assert.deepEqual(depart.kakobuy, { bloque: false });
  assert.equal(depart.local, true);
  assert.deepEqual(depart.perso.boutiques, VENDEURS, 'les vendeurs enregistrés sont là dès le départ');
  for (const corps of [{ rubrique: 'autre', cle: 'a', valeur: 1 }, { rubrique: '__proto__', cle: 'a', valeur: 1 }, { rubrique: 'favoris', cle: '__proto__', valeur: {} }, { rubrique: 'favoris', cle: 'a', valeur: 'x'.repeat(9000) }, { vider: 'constructor' },
    // Un élément incomplet empêcherait une page de s'afficher.
    { rubrique: 'favoris', cle: 'a', valeur: { plateforme: 'weidian', id: '1' } }, { rubrique: 'liste', cle: 'a', valeur: { plateforme: 'weidian', id: '1', titre: {}, boutique: 'x' } },
    { rubrique: 'boutiques', cle: 'a', valeur: { plateforme: 'ebay', id: '1', nom: 'x' } }, { rubrique: 'boutiques', cle: 'a', valeur: { plateforme: 'taobao', id: '1' } }, { rubrique: 'reglages', cle: 'marge', valeur: { a: 1 } }]) {
    assert.deepEqual((await poster('/api/perso', corps)).json(), { ok: false });
  }
  assert.equal((await poster('/api/perso', { rubrique: 'x'.repeat(400_000) })).statut, 400);
  assert.equal((await demander('/api/boutique/ebay/12345678')).statut, 404);
  assert.equal((await demander('/api/article/weidian/..%2f..')).statut, 404);
  assert.equal((await demander('/api/nimporte')).statut, 404);
});

test('Une capture donne le nom du vendeur, et les images bizarres sont refusées', { timeout: 60_000 }, async () => {
  const { l, h, pixels } = await captureDeTest();
  const envoyer = (taille, octets, options) => poster('/api/capture?' + taille, undefined, { octets: Buffer.from(octets), ...options });
  const r = await envoyer(`l=${l}&h=${h}`, pixels);
  assert.equal(r.statut, 200);
  assert.equal(r.json().nom, '青木清仓店');
  assert.equal((await demander(`/api/capture?l=${l}&h=${h}`, { methode: 'POST', octets: Buffer.from(pixels) })).statut, 403, 'un autre site ne peut pas s’en servir');
  for (const taille of ['', 'l=0&h=0', 'l=8&h=8', 'l=-300&h=85', 'l=99999&h=16', 'l=8000&h=8000', 'l=30.5&h=20', 'l=abc&h=20']) {
    assert.equal((await envoyer(taille, pixels.subarray(0, 300))).statut, 400, taille);
  }
  assert.match((await envoyer(`l=${l}&h=${h}`, pixels.subarray(3))).json().erreur, /incomplète/);
  assert.match((await envoyer('l=20&h=20', pixels)).json().erreur, /trop lourde/);
});

test('Une copie par jour permet de revenir en arrière, et de changer d’avis', async () => {
  const copies = (await demander('/api/sauvegardes')).json();
  assert.equal(copies.length, 1, 'faite avant le premier changement');
  assert.deepEqual([copies[0].boutiques, copies[0].favoris, copies[0].avantRetour], [2, 0, false]);
  const { avant, perso } = (await poster('/api/sauvegardes', { nom: copies[0].nom })).json();
  assert.deepEqual(Object.keys(perso.favoris), [], 'le favori ajouté depuis n’y est plus');
  const apres = (await demander('/api/sauvegardes')).json();
  assert.deepEqual([apres.length, apres.find(c => c.nom === avant).favoris], [2, 1], 'ce qu’on vient de quitter est gardé aussi');
  assert.deepEqual(Object.keys((await poster('/api/sauvegardes', { nom: avant })).json().perso.favoris), ['weidian:7800000000']);
  for (const nom of ['../perso.json', 'perso.json', '2026-01-01.json', '', null, {}]) assert.equal((await poster('/api/sauvegardes', { nom })).statut, 404);
});

test('Tes données s’enregistrent dans un fichier, et s’ajoutent sur un autre PC', async () => {
  const fichier = await demander('/api/mes-donnees');
  assert.match(fichier.entetes['content-disposition'], /^attachment; filename="vitrine-mes-donnees\.json"$/);
  const donnees = fichier.json();
  assert.deepEqual(donnees.boutiques, VENDEURS);
  donnees.favoris = Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [`weidian:${10_000 + i}`, { plateforme: 'weidian', id: String(10_000 + i), titre: { zh: '牛仔裤'.repeat(60) }, t: i }]));
  const { avant, perso } = (await poster('/api/sauvegardes', { reprendre: donnees })).json();
  assert.equal(Object.keys(perso.favoris).length, 1201, 'même un gros fichier passe, et rien ne disparaît');
  assert.equal((await poster('/api/sauvegardes', { reprendre: { nimporte: 1 } })).statut, 400);
  assert.equal(Object.keys((await poster('/api/sauvegardes', { nom: avant })).json().perso.favoris).length, 1);
});

test('iPhone : fermé au départ, puis chaque téléphone a sa clé', async () => {
  await assert.rejects(demander('/', { hote: IPHONE }), { code: 'ECONNREFUSED' });

  const t = (await poster('/api/telephone', { actif: true })).json();
  assert.equal(t.actif, true);
  assert.equal(t.adresse, `${IPHONE}:${PORT}`);
  assert.deepEqual(t.telephones, []);
  assert.ok(t.qr.length >= 21 && t.qr.every(l => l.length === t.qr.length));
  const { search } = new URL(t.url);

  const sansCle = await demander('/', { hote: IPHONE });
  assert.equal(sansCle.statut, 401);
  assert.match(sansCle.texte, /Il manque la clé/);
  const style = createHash('sha256').update(sansCle.texte.match(/<style>([\s\S]*)<\/style>/)[1]).digest('base64');
  assert.ok(sansCle.entetes['content-security-policy'].includes(`'sha256-${style}'`), 'le navigateur accepte le style de cette page');
  for (const chemin of ['/api/depart', '/style.css', '/js/app.js', '/manifest.webmanifest']) assert.equal((await demander(chemin, { hote: IPHONE })).statut, 401, chemin);
  assert.equal((await poster('/api/capture?l=20&h=20', undefined, { hote: IPHONE, octets: Buffer.alloc(1200) })).statut, 401);
  const mauvais = await demander('/?cle=fausse', { hote: IPHONE });
  assert.equal(mauvais.statut, 401);
  assert.match(mauvais.texte, /Ce QR code ne marche plus/);

  const entrer = async (chemin, appareil) => {
    const r = await demander(chemin + search, { hote: IPHONE, entetes: { 'User-Agent': appareil } });
    assert.equal(r.statut, 302);
    assert.equal(r.entetes.location, chemin, 'la clé ne reste pas dans l’adresse');
    const [temoin] = r.entetes['set-cookie'];
    assert.match(temoin, /HttpOnly; SameSite=Lax/);
    return { Cookie: temoin.split(';')[0], 'User-Agent': appareil };
  };
  const entetes = await entrer('/wishlist', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
  const autre = await entrer('/', 'Mozilla/5.0 (Linux; Android 15)');
  assert.notEqual(entetes.Cookie, autre.Cookie);
  assert.ok(!entetes.Cookie.includes(search.slice(5)), 'le code du QR n’est pas la clé du téléphone');

  assert.equal((await demander('/', { hote: IPHONE, entetes })).statut, 200);
  const depart = (await demander('/api/depart', { hote: IPHONE, entetes })).json();
  assert.equal(depart.local, false);
  assert.equal(depart.perso.favoris['weidian:7800000000'].id, '7800000000', 'mêmes favoris que sur le PC');

  // Par le Wi-Fi, tout arrive compressé ; sur le PC, ce serait du temps perdu.
  const compact = await demander('/style.css', { hote: IPHONE, entetes: { ...entetes, 'Accept-Encoding': 'gzip, deflate' } });
  assert.equal(compact.entetes['content-encoding'], 'gzip');
  assert.ok(compact.poids < compact.texte.length / 3);
  assert.equal(compact.texte, (await demander('/style.css', { entetes: { 'Accept-Encoding': 'gzip' } })).texte);
  assert.equal((await demander('/style.css', { entetes: { 'Accept-Encoding': 'gzip' } })).entetes['content-encoding'], undefined);
  const flux = await demander('/api/envies', { hote: IPHONE, entetes: { ...entetes, 'Accept-Encoding': 'gzip' } });
  assert.deepEqual([flux.entetes['content-encoding'], flux.texte], ['gzip', '{"e":"fin"}\n']);

  // Le téléphone ne peut ni voir les clés, ni changer les réglages du PC.
  assert.deepEqual((await demander('/api/telephone', { hote: IPHONE, entetes })).json(), { actif: true, local: false });
  for (const [route, corps] of [['telephone', { actif: false }], ['telephone', { retirer: 'x' }], ['raccourci', {}], ['sauvegardes', { nom: 'x' }]]) {
    assert.equal((await poster('/api/' + route, corps, { hote: IPHONE, entetes })).statut, 400, route);
  }
  for (const chemin of ['/api/sauvegardes', '/api/mes-donnees']) assert.equal((await demander(chemin, { hote: IPHONE, entetes })).statut, 400);
  assert.equal(depart.raccourci, false);

  // L'icône posée sur l'écran d'accueil contient la clé de ce téléphone : elle marche même sans témoin.
  const icone = (await demander('/manifest.webmanifest', { hote: IPHONE, entetes })).json().start_url;
  assert.equal(icone, '/?cle=' + entetes.Cookie.split('=')[1]);
  assert.equal((await demander(icone, { hote: IPHONE })).entetes['set-cookie'][0].split(';')[0], entetes.Cookie);
  assert.equal((await demander('/manifest.webmanifest')).json().start_url, '/');

  // Retirer un téléphone ne gêne pas l'autre.
  const { telephones } = (await demander('/api/telephone')).json();
  assert.deepEqual(telephones.map(x => x.nom).sort(), ['Téléphone Android', 'iPhone']);
  assert.ok(!JSON.stringify(telephones).includes('empreinte'));
  await poster('/api/telephone', { retirer: telephones.find(x => x.nom === 'iPhone').id });
  assert.equal((await demander('/', { hote: IPHONE, entetes })).statut, 401);
  assert.equal((await demander(icone, { hote: IPHONE })).statut, 401);
  assert.equal((await demander('/', { hote: IPHONE, entetes: autre })).statut, 200);

  const coupe = (await poster('/api/telephone', { actif: false })).json();
  assert.equal(coupe.actif, false);
  await assert.rejects(demander('/', { hote: IPHONE, entetes: autre }));

  const rouvert = (await poster('/api/telephone', { actif: true })).json();
  assert.deepEqual(rouvert.telephones, []);
  assert.equal((await demander('/', { hote: IPHONE, entetes: autre })).statut, 401, 'les anciennes clés ne marchent plus');
  assert.equal((await demander('/' + search, { hote: IPHONE })).statut, 401, 'l’ancien QR code non plus');
  await new Promise(r => setTimeout(r, 700));
  assert.ok(!(await readFile(path.join(donnees.dossier, 'telephone.json'), 'utf8')).includes(new URL(rouvert.url).searchParams.get('cle')), 'le code du QR n’est pas écrit sur le disque');
});

test('Une page fermée au milieu d’une réponse ne fait pas tomber le site', async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(ok => {
      const r = http.get({ host: PC, port: PORT, path: '/api/resume', headers: { Host: `localhost:${PORT}` } }, rep => { rep.destroy(); ok(); });
      r.on('error', ok);
    });
  }
  assert.equal((await demander('/api/pouls')).json().app, 'vitrine');
  assert.ok((await readdir(donnees.dossier)).includes('perso.json'));
});
