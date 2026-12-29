/** Tout ce que le serveur renvoie passe par ici : les protections du navigateur, et la compression pour le téléphone. */
import { constants, createGzip, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { ErreurSource } from './reseau.js';

const compresser = promisify(gzip);

/** Règles que le navigateur fait respecter : aucun programme venu d'ailleurs ne tourne dans Vitrine, et aucun site ne peut l'afficher dans le sien. */
const SECURITE = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; manifest-src 'self'; "
    + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), midi=(), display-capture=(), browsing-topics=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/** Sur ce PC, compresser ferait perdre du temps. Par le Wi-Fi, une grande boutique passe de 800 à 130 Ko. */
const petit = (res, type) => res.parWifi && /text|json|svg/.test(type) && /\bgzip\b/.test(res.req.headers['accept-encoding'] ?? '');
const COMPRESSE = { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' };

export async function envoyer(res, statut, corps, entetes = {}) {
  const complets = { ...SECURITE, 'Cache-Control': 'no-store', ...entetes };
  if (corps?.length > 1000 && petit(res, entetes['Content-Type'])) {
    corps = await compresser(corps, { level: 7 });
    Object.assign(complets, COMPRESSE);
  }
  if (corps !== undefined) complets['Content-Length'] = Buffer.byteLength(corps);
  res.writeHead(statut, complets);
  res.end(corps);
}

export const envoyerJson = (res, valeur, statut = 200) => envoyer(res, statut, JSON.stringify(valeur), { 'Content-Type': 'application/json; charset=utf-8' });

/** Un fichier du site. Une adresse qui porte la version ne changera jamais de contenu : le navigateur peut la garder un an. */
export async function envoyerFichier(req, res, f) {
  const entetes = { 'Content-Type': f.type, 'Cache-Control': f.fige ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: f.etiquette };
  if (req.headers['if-none-match'] === f.etiquette) return envoyer(res, 304, undefined, entetes);
  return envoyer(res, 200, req.method === 'HEAD' ? undefined : f.corps, entetes);
}

const STATUTS = { introuvable: 404, refus: 400, lent: 504, bloque: 503, panne: 502 };

function decrireErreur(e) {
  if (e instanceof ErreurSource) return { erreur: e.message, genre: e.genre };
  console.error(e);
  return { erreur: 'Un problème imprévu est arrivé dans le site. Réessaie.', genre: 'interne' };
}

export function envoyerErreur(res, e) {
  if (res.headersSent) return res.end();
  return envoyerJson(res, decrireErreur(e), e instanceof ErreurSource ? STATUTS[e.genre] ?? 502 : 500);
}

/** Envoie des morceaux de réponse au fur et à mesure : une ligne JSON par message. */
export async function envoyerFlux(res, produire) {
  let ferme = false;
  res.on('close', () => { ferme = true; });
  const type = 'application/x-ndjson; charset=utf-8';
  const compact = petit(res, type) && createGzip({ level: 5 });
  res.writeHead(200, { ...SECURITE, 'Cache-Control': 'no-store', 'Content-Type': type, ...(compact ? COMPRESSE : null) });
  if (compact) compact.pipe(res);
  const sortie = compact || res;
  const emettre = message => {
    if (ferme) return;
    sortie.write(JSON.stringify(message) + '\n');
    if (compact) compact.flush(constants.Z_SYNC_FLUSH); // chaque message part tout de suite
  };
  try {
    await produire(emettre, () => !ferme);
  } catch (e) {
    emettre({ e: 'erreur', ...decrireErreur(e) });
  }
  sortie.end();
}
