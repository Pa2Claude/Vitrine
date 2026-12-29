/** Miniatures : les photos d'origine pèsent jusqu'à 2 Mo, leurs versions réduites quelques dizaines de Ko, selon ce que l'écran peut montrer. */
const NET = globalThis.devicePixelRatio > 1.25; // un téléphone montre deux ou trois points là où un écran de PC en montre un
const CARTE = NET ? 480 : 300;
export const EN_GRAND = NET ? 960 : 480;

/** `taille` : la largeur voulue. Les cartes d'articles sont un peu plus hautes que larges ; les autres miniatures sont carrées. */
export function vignette(url, taille = CARTE) {
  if (!url) return null;
  const haut = taille === CARTE || taille === EN_GRAND ? taille * 1.25 : taille;
  if (/^https:\/\/[\w.-]+\.geilicdn\.com\//.test(url)) return `${url}.webp?w=${taille}&h=${haut}&cp=1`;
  if (/^https:\/\/[\w.-]+\.alicdn\.com\//.test(url)) return `${url}_${taille}x${taille}q90.jpg_.webp`;
  return url;
}

/** Grande photo de la fiche, entière (non rognée). */
export function grande(url) {
  if (!url) return null;
  if (/^https:\/\/[\w.-]+\.geilicdn\.com\//.test(url)) return `${url}.webp?w=1000&h=1000`;
  if (/^https:\/\/[\w.-]+\.alicdn\.com\//.test(url)) return `${url}_960x960q90.jpg_.webp`;
  return url;
}
