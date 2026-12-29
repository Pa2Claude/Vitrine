/**
 * Traduction des titres en français, avec MyMemory (gratuit, sans compte, environ 5 000 caractères par jour).
 * Chaque titre traduit est gardé pour toujours : on ne le redemande jamais.
 */
import { demanderJson } from './reseau.js';
import { ecrire, lire } from './stockage.js';
import { epurer, remplacerMarques, separerMarque } from '../../site/js/marques.js';

const FICHIER = 'traductions.json';
const OCTETS_MAX = 480; // MyMemory refuse les textes de plus de 500 octets
const GARDEES = 20_000;

let connues = null; // Map texte → français
let epuiseJusqua = 0;
const enCours = new Map(); // texte → Promise<string|null>

const chinois = t => /[\u4e00-\u9fff]/.test(t);
const octets = t => Buffer.byteLength(t, 'utf8');

async function charger() {
  connues ??= new Map(Object.entries((await lire(FICHIER)) ?? {}));
  return connues;
}

function retenir(texte, francais) {
  connues.delete(texte);
  connues.set(texte, francais);
  while (connues.size > GARDEES) connues.delete(connues.keys().next().value);
  ecrire(FICHIER, () => Object.fromEntries(connues), 1500);
}

const nettoyer = t => {
  const v = t.replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
  return v && v[0].toUpperCase() + v.slice(1);
};

/** Une réponse encore pleine de chinois n'est pas une traduction. */
const valable = t => t && (t.match(/[\u4e00-\u9fff]/g)?.length ?? 0) <= t.length * 0.15;

function prochainMinuit() {
  const d = new Date();
  d.setUTCHours(24, 5, 0, 0);
  return d.getTime();
}

async function interroger(texte, de) {
  const r = await demanderJson(
    `https://api.mymemory.translated.net/get?langpair=${de}%7Cfr&q=${encodeURIComponent(texte)}`,
    { source: 'MyMemory', delai: 12_000, essais: 1 },
  );
  const reponse = String(r?.responseData?.translatedText ?? '');
  if (r?.quotaFinished || Number(r?.responseStatus) === 429 || /MYMEMORY WARNING/i.test(reponse)) {
    // MyMemory précise parfois quand ça repart : « NEXT AVAILABLE IN 05 HOURS 23 MINUTES »
    const attente = reponse.match(/(\d+)\s*HOURS?\s*(\d+)\s*MINUTES?/i);
    epuiseJusqua = attente ? Date.now() + (attente[1] * 60 + Number(attente[2]) + 1) * 60_000 : prochainMinuit();
    return null;
  }
  return Number(r?.responseStatus) === 200 ? reponse : null;
}

/**
 * Ce qu'on envoie vraiment : le titre chinois sans la marque. On ne gaspille pas le quota gratuit,
 * et « Acne Studios » ne devient pas « Studios sans foi ».
 */
function preparer(texte) {
  if (!chinois(texte)) return { texte, marque: '', envoi: epurer(texte) };
  const { marque, reste } = separerMarque(remplacerMarques(texte));
  return { texte, marque, envoi: chinois(reste) ? reste : texte };
}

const recomposer = ({ marque }, francais) => (marque && francais ? `${marque} · ${francais}` : francais);

/** Traduit plusieurs titres d'un coup, un par ligne. Si les lignes ne correspondent plus, on refait un par un. */
async function traduireLot(lot, de) {
  const resultat = new Map();
  const retenirSiValable = (titre, brut) => {
    const francais = nettoyer(brut);
    if (valable(francais)) resultat.set(titre.texte, recomposer(titre, francais));
  };
  const reponse = await interroger(lot.map(t => t.envoi).join('\n'), de).catch(() => null);
  if (reponse === null) return resultat;
  const lignes = reponse.split('\n');
  if (lignes.length === lot.length) {
    lot.forEach((titre, i) => retenirSiValable(titre, lignes[i]));
    return resultat;
  }
  for (const titre of lot) {
    if (Date.now() < epuiseJusqua) break;
    retenirSiValable(titre, (await interroger(titre.envoi, de).catch(() => null)) ?? '');
  }
  return resultat;
}

function faireLots(textes) {
  const lots = [];
  let lot = [];
  let taille = 0;
  for (const t of textes.map(preparer)) {
    const n = octets(t.envoi) + 1;
    if (lot.length && taille + n > OCTETS_MAX) { lots.push(lot); lot = []; taille = 0; }
    lot.push(t);
    taille += n;
  }
  if (lot.length) lots.push(lot);
  return lots;
}

const propre = t => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim() : '');

/** Donne une fonction qui retrouve les traductions déjà faites, sans rien demander à personne. */
export async function dictionnaire() {
  const carnet = await charger();
  return texte => carnet.get(propre(texte)) ?? null;
}

/** @returns {Promise<{traductions: Record<string, string>, epuise: boolean}>} */
export async function traduire(demandes) {
  await charger();
  const textes = [...new Set(demandes.map(propre).filter(t => t && octets(t) <= OCTETS_MAX))].slice(0, 60);
  const aFaire = textes.filter(t => !connues.has(t) && !enCours.has(t));

  if (aFaire.length && Date.now() >= epuiseJusqua) {
    const lots = [
      ...faireLots(aFaire.filter(chinois)).map(l => [l, 'zh-CN']),
      ...faireLots(aFaire.filter(t => !chinois(t))).map(l => [l, 'en']),
    ];
    for (const [lot, de] of lots) {
      const promesse = traduireLot(lot, de).then(r => { for (const [t, fr] of r) retenir(t, fr); });
      for (const { texte } of lot) enCours.set(texte, promesse);
      promesse.finally(() => { for (const { texte } of lot) enCours.delete(texte); });
    }
  }
  await Promise.all(new Set(textes.map(t => enCours.get(t)).filter(Boolean)));

  const traductions = {};
  for (const t of textes) if (connues.has(t)) traductions[t] = connues.get(t);
  return { traductions, epuise: Date.now() < epuiseJusqua };
}
