/**
 * Toutes les requêtes vers l'extérieur passent par ici :
 *   - liste fermée de sites (le serveur ne peut pas servir à aller n'importe où) ;
 *   - délai maximum, taille maximum, une seule nouvelle tentative ;
 *   - quelques requêtes à la fois par site, pour ne pas les surcharger.
 */
import tls from 'node:tls';

// Des antivirus (Avast, par exemple) contrôlent les connexions sécurisées avec leur propre certificat, installé dans Windows.
// Node.js ne le connaît pas tout seul : on lui fait utiliser les certificats de l'ordinateur, comme un navigateur.
try {
  tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]);
} catch { /* version de Node.js sans cette fonction : on garde ses certificats habituels */ }

const NAVIGATEUR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

const HOTES = new Set([
  'webapi.oopbuy.com', 'www.cssbuy.com', 'api.fishgoo.com', 'usfans.com', 'www.kakobuy.com',
  'api.mymemory.translated.net', 'api.frankfurter.dev', 'open.er-api.com',
]);
/** Sites marchands : tous leurs sous-domaines sont permis, car les liens courts y rebondissent. */
const DOMAINES = [
  'weidian.com', 'youshop10.com', 'taobao.com', 'tmall.com', 'tmall.hk', 'tb.cn', 'taobao.global',
  '1688.com', 'yupoo.com',
];

const SIMULTANEES = 5;
const REBONDS = 6;

/** genre : 'introuvable' | 'panne' | 'lent' | 'bloque' | 'refus' */
export class ErreurSource extends Error {
  constructor(message, { source = '', genre = 'panne', statut = 0, cause } = {}) {
    super(message, { cause });
    this.name = 'ErreurSource';
    Object.assign(this, { source, genre, statut });
  }
}

export const introuvable = (message, source) => new ErreurSource(message, { source, genre: 'introuvable', statut: 404 });

export function hoteAutorise(u) {
  if (u.protocol !== 'https:' || (u.port && u.port !== '443') || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  return HOTES.has(h) || DOMAINES.some(d => h === d || h.endsWith('.' + d));
}

let appeler = (...a) => fetch(...a);
/** Pour les tests : remplace l'accès à Internet. */
export function remplacerFetch(f) { appeler = f ?? ((...a) => fetch(...a)); }

const files = new Map();
async function avecPlace(hote, action) {
  let f = files.get(hote);
  if (!f) files.set(hote, (f = { actives: 0, attente: [] }));
  if (f.actives >= SIMULTANEES) await new Promise(suite => f.attente.push(suite));
  else f.actives++;
  try {
    return await action();
  } finally {
    const suite = f.attente.shift();
    if (suite) suite(); // la place est transmise directement à la suivante
    else f.actives--;
  }
}

async function lireTexte(reponse, tailleMax) {
  const morceaux = [];
  let taille = 0;
  for await (const m of reponse.body ?? []) {
    taille += m.length;
    if (taille > tailleMax) throw new Error('réponse trop lourde');
    morceaux.push(m);
  }
  return Buffer.concat(morceaux).toString('utf8');
}

function decrirePanne(e, source) {
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return [`${source} met trop de temps à répondre.`, 'lent'];
  if (/CERT|SIGNATURE|SSL|TLS/.test(e.cause?.code ?? '')) {
    return [`La connexion sécurisée avec ${source} a été refusée. Un antivirus ou un filtre réseau en est souvent la cause.`, 'panne'];
  }
  return [`${source} ne répond pas. Vérifie ta connexion à Internet.`, 'panne'];
}

const pause = ms => new Promise(r => setTimeout(r, ms));

async function essayer(u, options, { delai, tailleMax }) {
  const signal = AbortSignal.timeout(delai);
  let cible = u;
  for (let rebond = 0; rebond <= REBONDS; rebond++) {
    if (!hoteAutorise(cible)) throw new ErreurSource(`Adresse non prévue : ${cible.hostname}`, { genre: 'refus' });
    const r = await appeler(cible, { ...options, redirect: 'manual', signal });
    const suite = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!suite) return { statut: r.status, url: cible.href, texte: await lireTexte(r, tailleMax) };
    await r.body?.cancel();
    cible = new URL(suite, cible);
    if (cible.protocol === 'http:') cible.protocol = 'https:';
    // Un lien court a donné sa vraie adresse : inutile d'aller plus loin.
    if (options.surRebond?.(cible.href)) return { statut: r.status, url: cible.href, texte: '' };
  }
  throw new Error('trop de redirections');
}

/**
 * @returns {Promise<{statut: number, url: string, texte: string}>}
 * Une réponse 4xx est rendue telle quelle : c'est à l'appelant de décider ce qu'elle veut dire.
 */
export async function demander(url, { source = 'Le site', entetes = {}, corps, delai = 12_000, essais = 2, tailleMax = 12e6, surRebond } = {}) {
  const u = new URL(url);
  const options = {
    method: corps === undefined ? 'GET' : 'POST',
    headers: {
      'User-Agent': NAVIGATEUR,
      Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
      ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...entetes,
    },
    body: corps === undefined ? undefined : JSON.stringify(corps),
    surRebond,
  };
  return avecPlace(u.hostname, async () => {
    let erreur;
    for (let n = 0; n < essais; n++) {
      if (n) await pause(500);
      try {
        const r = await essayer(u, options, { delai, tailleMax });
        if (r.statut < 500) return r;
        erreur = new ErreurSource(`${source} a un problème en ce moment (erreur ${r.statut}).`, { source, statut: r.statut });
      } catch (e) {
        if (e instanceof ErreurSource) throw e;
        const [message, genre] = decrirePanne(e, source);
        erreur = new ErreurSource(message, { source, genre, cause: e });
      }
    }
    throw erreur;
  });
}

export async function demanderJson(url, options = {}) {
  const r = await demander(url, options);
  try {
    return JSON.parse(r.texte);
  } catch {
    const source = options.source ?? 'Le site';
    const bloque = [401, 403, 429, 451].includes(r.statut);
    throw new ErreurSource(
      bloque ? `${source} refuse l'accès pour l'instant (erreur ${r.statut}). Réessaie plus tard.` : `${source} a renvoyé une réponse inattendue.`,
      { source, genre: bloque ? 'bloque' : 'panne', statut: r.statut },
    );
  }
}
