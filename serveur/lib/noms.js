/** Comparer des noms de vendeurs : les mêmes, ou à peu près les mêmes. */
import { enSimplifie } from './ecritures.js';

/** Ce qui est écrit sur les logos et les badges que Taobao, Tmall ou Weidian collent au nom d'un vendeur. */
export const LOGO = /^(?:淘宝?|天?猫|微店?|店|企业?|闲?鱼|咸鱼|官方|品牌|金牌|旗舰|直播|tmall|taobao|weidian|1688|hot|new|vip)$/i;

/** Le nom était peut-être précédé d'un logo que le lecteur n'a pas su séparer : ce qu'il reste sans lui. */
export const sansLogo = nom => String(nom).replace(/^(?:淘宝?|天猫|微店|企业?|闲鱼|官方|金牌)\s*(?=\S{2})/, '');

/** Sans majuscules, espaces, accents ni symboles, et dans une seule écriture du chinois. */
export const simplifier = t => enSimplifie(String(t ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));

/** Mots que des milliers de vendeurs mettent dans leur nom : ils comptent peu quand on compare. */
const BANALS = new RegExp([
  '官方旗舰店', '旗舰店', '专营店', '专卖店', '官方店?', '工作室', '服饰店?', '服装店?', '潮牌店?', '潮流店?', '男装店?', '女装店?', '鞋业', '外贸', '代购', '原创店?', '精品店?', '生活馆', '小店', '小铺', '店铺', '的店', '微店', '淘宝店?',
  '清仓店?', '特卖店?', '优选', '严选', '出品', '店', '铺', '馆',
  'official', 'weidian', 'taobao', 'studios?', 'stores?', 'shops?', 'sellers?', 'boutique', 'clothing', 'fashion', 'brand', 'vintage', 'archive', 'select', 'club', 'made',
].join('|'), 'giu');

const CHINOIS = /[\u3400-\u9fff]/;
/** Un caractère chinois vaut un mot ; une lettre, bien moins. */
const LETTRE = 0.4;

/** « 青木Studio（唯一店铺·没有分店） » : le vrai nom est avant la parenthèse, le reste est un message aux clients. */
export const sansMessage = nom => {
  const debut = String(nom).split(/[（(【[｜|]/)[0].trim();
  return simplifier(debut).length >= 2 ? debut : nom;
};
const formes = nom => [...new Set([nom, sansMessage(nom)])];

/** Le même nom ? `coupe` : il était trop long pour l'écran, on n'en a que le début. */
export function identique(nom, recherche, { coupe = false } = {}) {
  const r = simplifier(recherche);
  return !!r && (formes(nom).some(n => simplifier(n) === r) || (coupe && r.length >= 3 && simplifier(nom).startsWith(r)));
}

/** Ce qui distingue ce vendeur des autres : « 青木清仓店 » (la boutique de déstockage Qingmu) devient « 青木 ». */
export function coeur(nom) {
  const court = sansMessage(nom).replace(BANALS, ' ').replace(/\s+/g, ' ').trim();
  return simplifier(court).length >= 2 ? court : nom;
}

/** Un nom découpé en caractères, chacun avec son importance. */
function peser(nom) {
  const texte = simplifier(nom);
  const banals = new Set();
  for (const m of texte.matchAll(BANALS)) for (let i = 0; i < m[0].length; i++) banals.add(m.index + i);
  // Où commence chaque mot : « Bluefox studio » en a deux, « Fox奢潮 » trois.
  const debuts = new Set();
  let place = 0;
  for (const mot of String(nom).normalize('NFKD').match(/[\u3400-\u9fff]|[\p{L}\p{N}\p{M}'’]+?(?=[\u3400-\u9fff]|[^\p{L}\p{N}\p{M}'’]|$)/gu) ?? []) {
    debuts.add(place);
    place += simplifier(mot).length;
  }
  return [...texte].map((c, i) => ({ c, p: (CHINOIS.test(c) ? 1 : LETTRE) * (banals.has(i) ? 0.25 : 1), debut: debuts.has(i) }));
}

const poids = unites => unites.reduce((s, u) => s + u.p, 0);

/** Retouches nécessaires pour passer d'un nom à l'autre (distance de Levenshtein), selon l'importance de chaque caractère. */
function retouches(a, b) {
  let ligne = [0];
  for (const u of b) ligne.push(ligne.at(-1) + u.p);
  for (const x of a) {
    const suivante = [ligne[0] + x.p];
    for (let j = 0; j < b.length; j++) {
      const change = ligne[j] + (x.c === b[j].c ? 0 : Math.max(x.p, b[j].p));
      suivante.push(Math.min(change, ligne[j + 1] + x.p, suivante[j] + b[j].p));
    }
    ligne = suivante;
  }
  return ligne.at(-1);
}

const PETIT = 3 * LETTRE;

/** `bout` est-il un vrai morceau du nom ? Il doit commencer un mot : « MAD » n'est pas dans « nomad ». */
function contient(nom, bout) {
  // Deux caractères chinois ou trois lettres au moins ; et trois lettres doivent former un mot entier : « MAD » n'est pas dans « MADE ».
  if (poids(bout) < PETIT - 0.01) return false;
  const motEntier = poids(bout) < PETIT + 0.01;
  return nom.some((u, i) => u.debut && bout.every((x, j) => nom[i + j]?.c === x.c) && (!motEntier || (nom[i + bout.length]?.debut ?? true)));
}

const SEUIL = 0.55;

/** Prépare la comparaison avec un nom cherché. La fonction rendue donne 1 pour le même nom, 0 quand ils n'ont rien à voir. */
export function comparerA(recherche) {
  const r = peser(recherche);
  const coeurR = peser(coeur(recherche));
  const pr = poids(r);
  return nom => {
    let meilleure = 0;
    for (const forme of formes(nom)) {
      const n = peser(forme);
      const pn = poids(n);
      if (!pn || !pr) continue;
      const part = Math.min(pn, pr) / Math.max(pn, pr);
      let note = 1 - retouches(n, r) / Math.max(pn, pr);
      // Un nom contenu en entier dans l'autre : « 青木 » dans « 青木茶生活 ». Ou au moins ce qui le distingue.
      if (contient(n, r) || contient(r, n)) note = Math.max(note, 0.6 + 0.3 * part);
      else if (contient(n, coeurR) || contient(r, peser(coeur(forme)))) note = Math.max(note, 0.56 + 0.2 * part);
      meilleure = Math.max(meilleure, note);
    }
    return meilleure >= SEUIL ? meilleure : 0;
  };
}
