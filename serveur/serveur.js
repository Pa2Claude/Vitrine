/**
 * Serveur de Vitrine. Il montre le site et va chercher les données à ta place
 * (un navigateur n'a pas le droit de lire Weidian ou Taobao depuis une autre page).
 *
 *   node serveur/serveur.js            démarre
 *   node serveur/serveur.js --ouvrir   démarre et ouvre le navigateur
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';

import { articles, boutiques, recherche } from './lib/index.js';
import { comprendre } from './lib/capture.js';
import { taux } from './lib/change.js';
import * as envies from './lib/envies.js';
import { etatKakobuy } from './lib/kakobuy.js';
import * as lecteur from './lib/lecteur.js';
import * as miseajour from './lib/miseajour.js';
import * as perso from './lib/perso.js';
import * as raccourci from './lib/raccourci.js';
import { ENTETES_REFUS, pageRefus } from './lib/refus.js';
import { envoyer, envoyerErreur, envoyerFichier, envoyerFlux, envoyerJson } from './lib/reponses.js';
import { ErreurSource } from './lib/reseau.js';
import * as sauvegardes from './lib/sauvegardes.js';
import { lireSite } from './lib/site.js';
import { RACINE, toutEnregistrer } from './lib/stockage.js';
import * as telephone from './lib/telephone.js';
import * as traduction from './lib/traduction.js';

// Reconnaît ce dossier-ci : une autre copie de Vitrine a ses propres données.
const DOSSIER = createHash('sha256').update(RACINE.toLowerCase()).digest('hex').slice(0, 16);
const OUVRIR = process.argv.includes('--ouvrir');
const PORT_DEMANDE = Number(process.env.PORT) || 8750;
let port = PORT_DEMANDE;
let site = null;

// ---------------------------------------------------------------- Demandes

const refuser = message => new ErreurSource(message, { genre: 'refus' });

async function lireOctets(req, tailleMax) {
  if (Number(req.headers['content-length']) > tailleMax) throw refuser('Demande trop lourde.');
  let taille = 0;
  const morceaux = [];
  for await (const m of req) {
    taille += m.length;
    if (taille > tailleMax) throw refuser('Demande trop lourde.');
    morceaux.push(m);
  }
  return Buffer.concat(morceaux, taille);
}

const CORPS_MAX = 300_000;
const FICHIER_MAX = 20_000_000; // toutes tes données, rapportées d'un autre PC

async function lireCorps(req, tailleMax = CORPS_MAX) {
  const octets = await lireOctets(req, tailleMax);
  try {
    const v = JSON.parse(octets.toString('utf8') || '{}');
    if (v && typeof v === 'object') return v;
  } catch { /* traité juste en dessous */ }
  throw refuser('Demande illisible.');
}

const COTE = { min: 16, max: 8000 };
const POINTS_MAX = 3_500_000;

/** Le nom du vendeur sur une capture. L'image reste en mémoire le temps d'être lue : elle n'est ni gardée, ni envoyée ailleurs. */
async function lireCapture(req, l, h) {
  if (![l, h].every(n => Number.isInteger(n) && n >= COTE.min && n <= COTE.max) || l * h > POINTS_MAX) throw refuser('Cette image est trop grande ou trop petite.');
  const attendu = l * h * 3; // rouge, vert et bleu
  const octets = await lireOctets(req, attendu);
  if (octets.length !== attendu) throw refuser("L'image est arrivée incomplète. Réessaie.");
  return comprendre(await lecteur.lireTextes({ l, h, pixels: new Uint8Array(octets) }));
}

// ---------------------------------------------------------------- Routes

const NUMERO = /^\d{5,20}$/;
const JETON = /^[\w-]{5,300}$/;

function exigerBoutique(plateforme, id) {
  if (!boutiques.lisible({ plateforme, id })) throw new ErreurSource("Cette boutique n'existe pas.", { genre: 'introuvable' });
}

function exigerPc(local) {
  if (!local) throw refuser('Ce réglage se change uniquement sur le PC.');
}

/** Tes données, avec les titres français déjà connus. */
async function donneesPerso() {
  const [donnees, enFrancais] = await Promise.all([perso.tout(), traduction.dictionnaire()]);
  const traduire = a => (a?.titre ? { ...a, titre: { ...a.titre, fr: enFrancais(a.titre.zh || a.titre.en) } } : a);
  for (const rubrique of ['favoris', 'liste', 'vus']) {
    donnees[rubrique] = Object.fromEntries(Object.entries(donnees[rubrique]).map(([cle, a]) => [cle, traduire(a)]));
  }
  return donnees;
}

function noter(corps) {
  if (corps.vider) return perso.vider(corps.vider);
  return corps.rubrique === 'liste' && corps.valeur ? envies.noter(corps.cle, corps.valeur) : perso.modifier(corps);
}

async function resumerBoutiques(emettre) {
  const liste = Object.values((await perso.tout()).boutiques).filter(boutiques.lisible);
  const premiers = await Promise.all(liste.map(b => boutiques.resume(b.plateforme, b.id)));
  for (const r of premiers) emettre({ e: 'boutique', ...r });
  // Puis on relit celles qui datent, deux à la fois, pour voir s'il y a des nouveautés.
  const aRelire = premiers.filter(r => !r.aJour);
  const relire = async () => {
    for (let r = aRelire.shift(); r; r = aRelire.shift()) emettre({ e: 'boutique', ...await boutiques.resume(r.plateforme, r.id, { relire: true }) });
  };
  await Promise.all([relire(), relire()]);
  emettre({ e: 'fin' });
}

async function api(req, res, u, local) {
  const [, , route, ...reste] = u.pathname.split('/').map(decodeURIComponent);
  const q = nom => u.searchParams.get(nom) ?? undefined;

  if (req.method === 'GET') {
    switch (route) {
      case 'pouls': return envoyerJson(res, { app: 'vitrine', dossier: DOSSIER, version: site.version });
      case 'depart': {
        const [t, kakobuy, donnees, miseAJour] = await Promise.all([taux().catch(() => null), etatKakobuy(), donneesPerso(), local && miseajour.derniere()]);
        return envoyerJson(res, { version: site.version, taux: t, kakobuy, perso: donnees, local, raccourci: local && raccourci.possible, miseAJour });
      }
      case 'ouvrir': return envoyerJson(res, await recherche.resoudre((q('q') ?? '').slice(0, 4000)));
      case 'resume': return envoyerFlux(res, resumerBoutiques);
      case 'envies': return envoyerFlux(res, envies.suivre);
      case 'recherche': {
        const texte = (q('q') ?? '').trim().slice(0, 100);
        const titres = u.searchParams.getAll('t').slice(0, 4).map(t => t.trim().slice(0, 100)).filter(Boolean);
        return envoyerFlux(res, (emettre, ouverte) => (texte ? recherche.chercherParNom(texte, emettre, { titres, coupe: q('coupe') === '1', ouverte }) : emettre({ e: 'fin' })));
      }
      case 'boutique': {
        const [plateforme, id, partie] = reste;
        exigerBoutique(plateforme, id);
        if (partie === 'rayons') {
          const voulus = (q('n') ?? '').split(',').filter(n => /^\d{1,20}$/.test(n)).slice(0, 30);
          return envoyerFlux(res, emettre => boutiques.lireRayons(plateforme, id, voulus, emettre));
        }
        return envoyerFlux(res, emettre => boutiques.suivre(plateforme, id, emettre, { frais: q('frais') === '1' }));
      }
      case 'article': {
        const [plateforme, id, partie] = reste;
        if (!JETON.test(id ?? '') || (plateforme !== 'taobao' && !NUMERO.test(id))) throw new ErreurSource("Cet article n'existe pas.", { genre: 'introuvable' });
        if (partie === 'description') return envoyerJson(res, { blocs: await articles.description(plateforme, id) });
        const boutique = NUMERO.test(q('b') ?? '') ? q('b') : undefined;
        return envoyerJson(res, await articles.fiche(plateforme, id, { boutique, empreinte: q('e') }));
      }
      case 'telephone': return envoyerJson(res, local ? await telephone.etat() : { actif: true, local: false });
      case 'sauvegardes': {
        exigerPc(local);
        return envoyerJson(res, await sauvegardes.toutes());
      }
      case 'mes-donnees': {
        exigerPc(local);
        return envoyer(res, 200, JSON.stringify(await perso.tout()), { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="vitrine-mes-donnees.json"' });
      }
    }
  }

  if (req.method === 'POST') {
    if (route === 'capture') return envoyerJson(res, await lireCapture(req, Number(q('l')), Number(q('h'))));
    if (['telephone', 'raccourci', 'sauvegardes'].includes(route)) exigerPc(local);
    const corps = await lireCorps(req, route === 'sauvegardes' ? FICHIER_MAX : undefined);
    switch (route) {
      case 'traduire': return envoyerJson(res, await traduction.traduire(Array.isArray(corps.textes) ? corps.textes : []));
      case 'perso': return envoyerJson(res, { ok: await noter(corps) });
      case 'telephone': return envoyerJson(res, corps.retirer ? await telephone.retirer(corps.retirer) : corps.actif ? await telephone.activer(gerer, port) : await telephone.desactiver());
      case 'raccourci': return envoyerJson(res, await raccourci.creer());
      case 'sauvegardes': return envoyerJson(res, { avant: await (corps.reprendre ? perso.reprendre(corps.reprendre) : perso.revenir(corps.nom)), perso: await donneesPerso() });
      case 'lecteur': return envoyerJson(res, { ok: !lecteur.preparer() });
    }
  }
  throw new ErreurSource("Cette adresse n'existe pas.", { genre: 'introuvable' });
}

/** Manifeste : permet d'ajouter le site à l'écran d'accueil de l'iPhone, clé comprise. */
function manifeste(res, cle) {
  const manifest = {
    name: 'Vitrine', short_name: 'Vitrine', lang: 'fr', start_url: cle ? '/?cle=' + cle : '/', scope: '/', display: 'standalone',
    background_color: '#0a0a0c', theme_color: '#0a0a0c',
    icons: [180, 512].map(t => ({ src: `/icones/icone-${t}.png`, sizes: `${t}x${t}`, type: 'image/png' })),
  };
  return envoyer(res, 200, JSON.stringify(manifest), { 'Content-Type': 'application/manifest+json; charset=utf-8' });
}

const hotesPermis = () => new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`, telephone.hoteWifi()].filter(Boolean));

async function gerer(req, res) {
  try {
    // Sans ces deux contrôles, un site malveillant ouvert dans ton navigateur pourrait interroger Vitrine.
    if (!hotesPermis().has(req.headers.host ?? '')) return envoyer(res, 421, 'Adresse inattendue');
    const u = new URL(req.url, `http://${req.headers.host}`);
    const interne = u.pathname.startsWith('/api/');
    const provenance = req.headers['sec-fetch-site'];
    if (interne && provenance && provenance !== 'same-origin' && provenance !== 'none') return envoyer(res, 403, 'Demande refusée');
    if (req.method === 'POST' && req.headers['x-vitrine'] !== '1') return envoyer(res, 403, 'Demande refusée');
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) return envoyer(res, 405, 'Méthode refusée');

    const local = /^(?:::ffff:)?127\.0\.0\.1$|^::1$/.test(req.socket.localAddress ?? '');
    res.parWifi = !local;
    const visiteur = local ? null : telephone.laisserEntrer(req, u);
    if (!local && !visiteur) return await envoyer(res, 401, pageRefus(u.searchParams.has('cle')), ENTETES_REFUS);
    if (visiteur?.retenir) {
      u.searchParams.delete('cle');
      return await envoyer(res, 302, undefined, { Location: u.pathname + u.search, 'Set-Cookie': telephone.enteteTemoin(visiteur.cle) });
    }

    if (u.pathname === '/manifest.webmanifest') return await manifeste(res, visiteur?.cle);
    if (interne) return await api(req, res, u, local);
    const f = site.trouver(u.pathname);
    return await (f ? envoyerFichier(req, res, f) : envoyer(res, 404, 'Introuvable'));
  } catch (e) {
    await envoyerErreur(res, e);
  }
}

// ---------------------------------------------------------------- Démarrage

function ouvrirNavigateur(url) {
  const [commande, options] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(commande, options, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => {}).unref();
}

const ecouter = (adresse, p) => new Promise((ok, non) => {
  const s = http.createServer(gerer);
  s.once('error', non);
  s.listen(p, adresse, () => ok(s));
});

/** Ce même Vitrine tourne-t-il déjà ? Rend ce qu'il dit de lui, ou `null`. Une copie rangée dans un autre dossier ne compte pas. */
async function dejaLance(p) {
  try {
    const r = await fetch(`http://127.0.0.1:${p}/api/pouls`, { signal: AbortSignal.timeout(1500) });
    const autre = await r.json();
    return autre.app === 'vitrine' && autre.dossier === DOSSIER ? autre : null;
  } catch { return null; }
}

/** Après une mise à jour, l'ancienne version tient encore la place : on attend que sa fenêtre soit fermée. */
async function attendreSaFermeture(p) {
  console.log("\n  Une version plus ancienne de Vitrine est encore ouverte.\n\n  Ferme son autre fenêtre noire : la nouvelle s'ouvrira toute seule.");
  while (await dejaLance(p)) await new Promise(r => setTimeout(r, 700));
}

/** Les boutiques seulement regardées finissent par partir du disque. */
async function faireLeMenage() {
  const { boutiques: miennes, favoris, liste } = await perso.tout();
  await boutiques.nettoyer([...Object.values(miennes), ...[...Object.values(favoris), ...Object.values(liste)].map(a => a.boutique)]);
}

async function demarrer() {
  site = await lireSite();
  for (port = PORT_DEMANDE; ; port++) {
    try {
      await ecouter('127.0.0.1', port);
      break;
    } catch (e) {
      if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e;
      const autre = await dejaLance(port);
      if (autre && autre.version !== site.version) {
        await attendreSaFermeture(port);
        port--; // on reprend la même place
        continue;
      }
      if (autre) {
        console.log(`\n  Vitrine est déjà ouvert : http://localhost:${port}\n`);
        if (OUVRIR) ouvrirNavigateur(`http://localhost:${port}/`);
        process.exit(0);
      }
      if (process.env.PORT || port >= PORT_DEMANDE + 10) throw new Error(`Le port ${port} est déjà pris par un autre programme.`);
    }
  }
  // Certains navigateurs cherchent « localhost » en IPv6 d'abord.
  await ecouter('::1', port).catch(() => {});
  await telephone.demarrerSiActif(gerer, port);

  const { url } = await telephone.etat();
  console.log(`\n  Vitrine est ouvert.\n\n  Sur ce PC      http://localhost:${port}${url ? `\n  Sur l'iPhone   voir le QR code dans les réglages du site` : ''}`);
  console.log('\n  Garde cette fenêtre ouverte (tu peux la réduire).\n  Ferme-la pour arrêter le site.\n');
  if (OUVRIR) ouvrirNavigateur(`http://localhost:${port}/`);
  setTimeout(() => faireLeMenage().catch(e => console.error(e)), 60_000).unref();
}

let arret = false;
async function quitter() {
  if (arret) return;
  arret = true;
  await toutEnregistrer().catch(() => {});
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, quitter);
// Une erreur imprévue dans un coin du programme ne ferme pas tout le site.
process.on('unhandledRejection', e => console.error(e));

demarrer().catch(e => {
  console.error(`\n  Vitrine n'a pas pu démarrer : ${e.message}\n`);
  process.exit(1);
});
