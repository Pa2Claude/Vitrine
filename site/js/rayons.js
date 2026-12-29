/**
 * Range les articles d'une boutique par marque. Les vendeurs ne l'indiquent nulle part : on la lit dans les titres.
 * On reconnaît les marques connues, et celles que le vendeur répète au début de ses titres (« Magliano 25ss 牛仔裤 »).
 * Certains vendeurs Weidian ont aussi créé leurs propres rayons, parfois un par marque : on s'en sert quand ils existent.
 */
import { MARQUES_CONNUES } from './marques-connues.js';
import { simplifier } from './titres.js';
import { estUnType } from './types.js';

const CHINOIS = /[\u3400-\u9fff]/;
/** « Off-White », « off white » et « offwhite » sont la même marque. */
const cleMarque = nom => simplifier(nom).replace(/[^\p{L}\p{N}]/gu, '');
const estSigle = nom => /^[A-Z&]{2,3}$/.test(nom);

// ---------------------------------------------------------------- Marques connues

const noms = new Map(); // clé → nom affiché
const latines = new Map(); // écriture simplifiée → clé
const sigles = new Map([['Ann', 'anndemeulemeester'], ['Ami', 'amiparis']]); // « RO » → clé, avec ses majuscules
const chinoises = new Map(); // surnom → clé
for (const ligne of MARQUES_CONNUES.trim().split('\n')) {
  const [nom, autres = ''] = ligne.split(': ');
  const cle = cleMarque(nom);
  noms.set(cle, nom);
  for (const ecriture of [nom, ...autres.split(', ').filter(Boolean)]) {
    if (CHINOIS.test(ecriture)) chinoises.set(ecriture, cle);
    else if (estSigle(ecriture)) sigles.set(ecriture, cle);
    else latines.set(cleMarque(ecriture), cle);
  }
}
const SURNOMS = new RegExp([...chinoises.keys()].sort((a, b) => b.length - a.length).map(s => (s === '巴黎' ? '巴黎(?!圣日耳曼|风|时装|铁塔|街头)' : s)).join('|'), 'g');
const MOTS_MAX = 5;

/** Cherche des noms écrits en lettres latines, collés ou en plusieurs mots : « RickOwens », « rick owens », « WE11DONE ». */
function* ecrituresLatines(titre) {
  const morceaux = [...simplifier(titre).matchAll(/[a-z]+|\d+/g)].map(m => ({ texte: m[0], debut: m.index, fin: m.index + m[0].length }));
  const proches = (a, b) => b.debut - a.fin <= 3;
  for (let i = 0; i < morceaux.length; i++) {
    let mot = '';
    for (let j = i; j < morceaux.length && j < i + MOTS_MAX && (j === i || proches(morceaux[j - 1], morceaux[j])); j++) {
      mot += morceaux[j].texte;
      if (j === i || mot.length > 4 || /\d/.test(mot)) yield mot; // « am i » n'est pas la marque Ami
    }
  }
}

/** Ajoute à `cles` les marques dont le nom se trouve dans un titre. */
function chercher(titre, cles, { latines, sigles }) {
  if (!/[A-Za-z]/.test(titre)) return;
  for (const mot of ecrituresLatines(titre)) if (latines.has(mot)) cles.add(latines.get(mot));
  if (sigles.size) for (const [mot] of titre.matchAll(/[A-Za-z&]+/g)) if (sigles.has(mot)) cles.add(sigles.get(mot));
}

const CONNUES = { latines, sigles };
function marquesConnues(titre) {
  const cles = new Set();
  if (CHINOIS.test(titre)) for (const [surnom] of titre.matchAll(SURNOMS)) cles.add(chinoises.get(surnom));
  chercher(titre, cles, CONNUES);
  return cles;
}

// ---------------------------------------------------------------- Marques que la liste ne connaît pas

/** Saisons et années : « 25ss », « FW24 », « 2024AW ». */
const SAISON = /(?:19|20)?\d{2}\s*(?:ss|fw|aw|s\/s|f\/w|a\/w)(?![a-z])|(?<![a-z])(?:ss|fw|aw)\s*(?:19|20)?\d{2}|(?:19|20)\d{2}/gi;
/** Mots en lettres latines qui ne sont pas des marques : styles, matières, arguments de vente, chanteurs. */
const ORDINAIRES = new Set(`
new hot sale vip top best nice cool good free original og vintage retro opium 0pium drill y2k punk goth gothic emo grunge rap hiphop hip hop street streetwear style fashion classic basic vibe ultralight
logo print oversize oversized boxy baggy loose slim fit cleanfit clean cityboy city boy girl boys girls man men mens woman women womens unisex kids american usa uk japan japanese korea korean italy italian france french paris london york
black white red blue green pink grey gray brown yellow purple orange beige cream navy khaki washed wash raw denim cotton wool leather nylon mesh knit zip up full half double single heavy heavyweight light soft
summer winter spring autumn fall season collection series limited edition version pro max mini plus the and with for from of in on by x cp ins diy pu pvc xl xxl gsm no love tour travel sport sports outdoor
other others brand brands all more item items product products custom replica quality batch stock ready pre order preorder cortis carti playboi playboicarti yvl kanye west ye drake bloody
`.trim().split(/\s+/));
/** Ceux-là terminent bien un nom (« Far Archive », « Thug Club »), mais n'en sont pas un tout seuls. */
const JAMAIS_SEULS = new Set('archive archives studio studios club team world star project projects gallery company'.split(' '));

/** Ce qui est écrit en lettres latines au début d'un titre, sans la saison ni les mots ordinaires. `null` si ça ne ressemble pas à une marque. */
function debutDeTitre(titre) {
  if (!CHINOIS.test(titre)) return null; // un titre entièrement en anglais : impossible de savoir où finit la marque
  const m = titre.replace(SAISON, ' ').replace(/^[\s\p{P}\p{S}]*(?:【[^】]*】|「[^」]*」|（[^）]*）)?\s*/u, '').match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .&'’-]{1,28}?)[\s.&'’-]*(?=[\u3400-\u9fff（(「【/|+×·,，_]|$)(.{0,3})/u);
  if (!m || /^(?:风|系|同款|款|码|版|型|领|恤|裤|标|字)/.test(m[2])) return null; // « OL风格 » est un style, « T恤 » un vêtement
  const mots = m[1].trim().split(/\s+/);
  while (mots.length && (ORDINAIRES.has(cleMarque(mots.at(-1))) || estUnType(mots.at(-1)))) mots.pop();
  if (!mots.length || mots.length > 4 || mots.every(mot => ORDINAIRES.has(cleMarque(mot)) || JAMAIS_SEULS.has(cleMarque(mot)))) return null;
  const nom = mots.join(' ');
  return (nom.match(/\p{L}/gu) ?? []).length >= 2 ? nom : null;
}

/** « MAGLIANO » ou « magliano » s'écrit « Magliano ». Un sigle court reste en majuscules. */
const bienEcrire = nom => (nom.length > 4 && nom === nom.toUpperCase() ? nom.toLowerCase() : nom).replace(/(?<![\p{L}\p{N}'’])\p{L}/gu, l => l.toUpperCase());

/**
 * Lit les marques de tous les articles d'une boutique. `duVendeur` : celles de ses rayons, à chercher aussi dans les titres.
 * @returns {{ de(a): Set<string>, nom(cle): string }} les clés des marques d'un article, et le nom à afficher pour chacune
 */
export function lireMarques(articles, duVendeur = new Map()) {
  const titre = a => a.titre.zh || a.titre.en || '';
  const lues = new Map(articles.map(a => [a, marquesConnues(titre(a))]));
  const candidats = new Map(); // clé → { écriture → nombre de titres }
  for (const [a, cles] of lues) {
    const nom = cles.size ? null : debutDeTitre(titre(a));
    if (!nom) continue;
    const connue = sigles.get(nom.toUpperCase());
    if (connue) { cles.add(connue); continue; }
    const cle = cleMarque(nom);
    if (!candidats.has(cle)) candidats.set(cle, new Map());
    candidats.get(cle).set(nom, (candidats.get(cle).get(nom) ?? 0) + 1);
  }
  // Un nom répété au début de plusieurs titres : c'est une marque.
  const nouveaux = new Map([...duVendeur].filter(([cle]) => !noms.has(cle)).map(([cle, { nom }]) => [cle, nom]));
  for (const [cle, ecritures] of candidats) {
    if (nouveaux.has(cle) || [...ecritures.values()].reduce((s, n) => s + n, 0) < 2) continue;
    nouveaux.set(cle, bienEcrire([...ecritures].sort((a, b) => b[1] - a[1])[0][0]));
  }
  // « Far Archive » et « Far Archive Vibe » : le plus court suffit.
  for (const cle of [...nouveaux.keys()]) if ([...nouveaux.keys()].some(c => c !== cle && c.length >= 4 && cle.startsWith(c))) nouveaux.delete(cle);
  if (nouveaux.size) {
    const parEcriture = sorte => new Map([...nouveaux].filter(([, nom]) => estSigle(nom) === sorte).map(([cle, nom]) => [sorte ? nom : cle, cle]));
    const locales = { latines: parEcriture(false), sigles: parEcriture(true) };
    for (const [a, cles] of lues) chercher(titre(a), cles, locales);
  }
  const AUCUNE = new Set();
  return { de: a => lues.get(a) ?? AUCUNE, nom: cle => noms.get(cle) ?? nouveaux.get(cle) ?? cle };
}

// ---------------------------------------------------------------- Rayons du vendeur

const PAS_UN_NOM = /^(?:others?|other brands?|more|all|其[他它].*|更多.*|杂牌.*|全部.*)$/i;

/** La marque connue que désigne le nom d'un rayon, ou `null` : « LV », « Enfants Riches Deprimes（ERD） ». */
function marqueDuRayon(nom) {
  const trouvees = new Set([...marquesConnues(nom.trim().toUpperCase()), ...marquesConnues(nom)]);
  return trouvees.size === 1 ? [...trouvees][0] : null;
}

/** Les rayons qui portent le nom d'une marque : clé de la marque → { nom, rayons }. */
export function rayonsDeMarque(rayons) {
  const parMarque = new Map();
  const visiter = liste => {
    const lus = liste.map(r => [r, marqueDuRayon(r.nom)]);
    // Au milieu de marques connues, un nom inconnu en lettres latines est une marque aussi.
    const parmiDesMarques = lus.filter(([, cle]) => cle).length >= 2;
    for (const [r, connue] of lus) {
      const inconnue = parmiDesMarques && /^[^\u3400-\u9fff]*\p{L}{2}[^\u3400-\u9fff]*$/u.test(r.nom) && !PAS_UN_NOM.test(r.nom.trim()) && !estUnType(r.nom);
      const cle = connue ?? (inconnue ? cleMarque(r.nom) : null);
      if (cle) {
        if (!parMarque.has(cle)) parMarque.set(cle, { nom: noms.get(cle) ?? bienEcrire(r.nom), rayons: [] });
        parMarque.get(cle).rayons.push(r);
      }
      visiter(r.dedans ?? []);
    }
  };
  visiter(rayons ?? []);
  return parMarque;
}
