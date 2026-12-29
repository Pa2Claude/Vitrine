/** Surnoms chinois des marques. Sans ça, la traduction les prend au pied de la lettre. */
const MARQUES = {
  忧郁的富二代: 'Enfants Riches Déprimés|ERD', 忧郁富二代: 'Enfants Riches Déprimés|ERD', 克罗心: 'Chrome Hearts', 巴黎世家: 'Balenciaga', 斯图西: 'Stüssy',
  石头岛: 'Stone Island', 始祖鸟: "Arc'teryx", 北面: 'The North Face', 加拿大鹅: 'Canada Goose', 盟可睐: 'Moncler', 蒙口: 'Moncler',
  卡哈特: 'Carhartt', 拉夫劳伦: 'Ralph Lauren', 巴宝莉: 'Burberry', 博柏利: 'Burberry', 古驰: 'Gucci', 路易威登: 'Louis Vuitton', 迪奥: 'Dior',
  普拉达: 'Prada', 缪缪: 'Miu Miu', 罗意威: 'Loewe', 圣罗兰: 'Saint Laurent', 纪梵希: 'Givenchy', 芬迪: 'Fendi', 赛琳: 'Celine', 思琳: 'Celine',
  葆蝶家: 'Bottega Veneta', 华伦天奴: 'Valentino', 范思哲: 'Versace', 爱马仕: 'Hermès', 香奈儿: 'Chanel', 蔻驰: 'Coach', 劳力士: 'Rolex',
  山本耀司: 'Yohji Yamamoto', 川久保玲: 'Comme des Garçons', 三宅一生: 'Issey Miyake', 西太后: 'Vivienne Westwood', 里克欧文斯: 'Rick Owens',
  阿迪达斯: 'Adidas', 三叶草: 'Adidas', 耐克: 'Nike', 新百伦: 'New Balance', 亚瑟士: 'Asics', 匡威: 'Converse', 彪马: 'Puma', 李宁: 'Li-Ning', 优衣库: 'Uniqlo',
};
// Après « | » : l'autre nom sous lequel la marque peut déjà être écrite dans le titre.
const LISTE = Object.entries(MARQUES).map(([surnom, noms]) => [surnom, noms.split('|')]).sort((a, b) => b[0].length - a[0].length);
const sansAccents = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Slogans publicitaires entre crochets (« 【现货秒发】 » = « en stock, envoi immédiat ») et émojis. */
const RECLAME = /[【[（(「][^】\])）」]*(?:现货|秒发|速发|包邮|特价|福利|清仓|爆款|新品|热卖|限时|活动|优惠|秒杀|推荐|高品质|质量|官方|破价)[^】\])）」]*[】\])）」]|[\p{Extended_Pictographic}\u{FE0F}‼❗]/gu;

/** Mots que les traducteurs automatiques des vendeurs écrivent de travers : « cotta » n'est pas de la terre cuite. */
const DE_TRAVERS = [[/\bcottas?\b/gi, 'T-shirt'], [/\byeglasses\b/gi, 'eyeglasses'], [/\bwn\s+jacket\b/gi, 'down jacket']];

export function epurer(titre) {
  const t = DE_TRAVERS.reduce((x, [faux, juste]) => x.replace(faux, juste), titre).replace(RECLAME, ' ').replace(/\s+/g, ' ').trim();
  return t.length >= 4 ? t : titre;
}

export function remplacerMarques(titre) {
  let t = epurer(titre);
  for (const [surnom, noms] of LISTE) {
    if (!t.includes(surnom)) continue;
    // « Carhartt卡哈特 » : la marque est déjà écrite, on retire juste le surnom.
    const dejaLa = noms.some(n => sansAccents(t).includes(sansAccents(n)));
    t = t.replaceAll(surnom, dejaLa ? ' ' : ` ${noms[0]} `);
  }
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Sépare la marque écrite en lettres latines au début du titre :
 * « Acne Studios 25ss 破洞牛仔裤 » → { marque: 'Acne Studios 25ss', reste: '破洞牛仔裤' }.
 */
export function separerMarque(titre) {
  const m = titre.match(/^([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 .&'’+*/×-]{2,60}?)[\s|·/-]*(?=[\u4e00-\u9fff「【（(])/);
  return m ? { marque: m[1].trim(), reste: titre.slice(m[0].length).trim() } : { marque: '', reste: titre };
}
