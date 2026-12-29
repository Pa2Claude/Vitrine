/** Traduit les options d'un article (taille, couleur…). L'original reste affiché quand un mot est inconnu. */
import { motsFrancais } from './glose.js';

const AXES = {
  Couleur: ['color', 'colour', 'colors', 'color classification', 'colour classification', 'color category', 'main color', '颜色', '颜色分类', '主要颜色', '色'],
  Taille: ['size', 'sizes', 'measure', '尺码', '尺寸', '码数', '大小', '鞋码', '规格尺码'],
  Modèle: ['style', 'styles', 'model', 'type', 'version', 'specification', 'specifications', 'spec', '款式', '型号', '规格', '版本', '类型', '分类', '套餐'],
  Matière: ['material', '材质', '面料'],
};
const NOMS_AXES = new Map(Object.entries(AXES).flatMap(([fr, mots]) => mots.map(m => [m, fr])));

const EST_TAILLE = /^(?:\d{2}(?:\.5)?|\d{2,3}\s?(?:码|cm)|\d?x{0,5}[sml]|x{1,5}l|均码|one size|free size)$/i;

/** Certains vendeurs nomment l'option n'importe comment (« jeans : 28, 30, 32 ») : on reconnaît alors les tailles. */
export function nomAxe({ nom, valeurs }) {
  const connu = NOMS_AXES.get(String(nom).trim().toLowerCase());
  if (connu) return connu;
  return valeurs.length > 0 && valeurs.every(v => EST_TAILLE.test(v.nom.trim())) ? 'Taille' : nom;
}

const carnet = mots => new Map(Object.entries(mots));
const COULEURS = carnet({
  black: 'noir', white: 'blanc', gray: 'gris', grey: 'gris', blue: 'bleu', red: 'rouge', green: 'vert', yellow: 'jaune', pink: 'rose', purple: 'violet',
  brown: 'marron', coffee: 'marron', beige: 'beige', apricot: 'beige', cream: 'crème', orange: 'orange', khaki: 'kaki', navy: 'bleu marine', silver: 'argenté', gold: 'doré',
  camel: 'camel', burgundy: 'bordeaux', wine: 'bordeaux',
});
const NUANCES = carnet({ dark: 'foncé', deep: 'foncé', light: 'clair', pale: 'clair' });
const PIECES = carnet({
  sweatshirt: 'sweat', hoodie: 'sweat à capuche', sweater: 'pull', shirt: 'chemise', top: 'haut', tops: 'haut', jacket: 'veste', coat: 'manteau', vest: 'gilet',
  trousers: 'pantalon', pants: 'pantalon', sweatpants: 'jogging', jeans: 'jean', shorts: 'short', skirt: 'jupe', dress: 'robe', set: 'ensemble', suit: 'ensemble',
});

/** « Dark Blue » → « Bleu foncé » ; « 灰色/卫衣 » → « Gris / sweat ». Renvoie `null` si on n'est pas sûr. */
export function valeurFrancaise(valeur) {
  const parties = String(valeur).split('/').map(p => p.trim()).filter(Boolean);
  const traduites = parties.map(partieFrancaise);
  return traduites.length && traduites.every(Boolean) ? majuscule(traduites.join(' / ')) : null;
}

function partieFrancaise(texte) {
  if (/[\u4e00-\u9fff]/.test(texte)) {
    if (/^均码$/.test(texte)) return 'taille unique';
    const mots = motsFrancais(texte);
    const reste = texte.replace(/[色\s]/g, '');
    return mots.length === 1 && reste.length <= 3 ? mots[0] : null;
  }
  const mots = texte.toLowerCase().replace(/\bcolou?r\b/g, '').split(/[\s-]+/).filter(Boolean);
  if (/^(?:one size|free size|average size|uniform size|one size fits all)$/i.test(texte)) return 'taille unique';
  if (/^adjustable$/i.test(texte)) return 'réglable';
  if (!mots.length || mots.length > 2) return null;
  if (mots.length === 1) return COULEURS.get(mots[0]) ?? PIECES.get(mots[0]) ?? null;
  const [nuance, couleur] = [NUANCES.get(mots[0]), COULEURS.get(mots[1])];
  return nuance && couleur ? `${couleur} ${nuance}` : null;
}

const majuscule = t => t[0].toUpperCase() + t.slice(1);
