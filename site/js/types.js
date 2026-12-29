/**
 * Devine le type d'un article d'après son titre chinois et/ou anglais.
 * L'ordre compte : la première règle qui correspond gagne
 * (une « veste en jean » ne doit pas finir dans les jeans).
 */
const REGLES = [
  ['sous-vetement', 'Sous-vêtements', /内裤|平角裤|内衣|文胸|\bboxers?\b|\bbriefs?\b|underwear/i],
  ['chaussures', 'Chaussures', /鞋|靴(?!型|裤)|\bshoes?\b|sneakers?|\bboots?\b|slippers?|loafers?|sandals?|\bclogs?\b|high heels/i],
  ['sac', 'Sacs', /背包|双肩包|挎包|手提包|单肩包|水桶包|腋下包|托特|钱包|卡包|腰包|胸包|包包|\bbags?\b|backpack|\btotes?\b|wallet|handbag|\bpurse\b/i],
  ['ensemble', 'Ensembles', /套装|两件套|三件套|tracksuit|(?:two|three|2|3)[- ]piece/i],
  ['short', 'Shorts', /短裤|五分裤|七分裤|沙滩裤|短牛仔(?!夹克|外套|衣|衬|裙|马甲)|\bshorts\b|\bjorts?\b/i],
  ['jean', 'Jeans', /牛仔(?!夹克|外套|衣|衬|马甲|背心|帽|包|裙|棉|卫)[^夹外衬套]*裤|牛仔$|丹宁裤|\bjeans?\b(?! jacket| shirt)|denim (?:pants|trousers)/i],
  ['pantalon', 'Pantalons', /裤|\bpants?\b|trousers|joggers?|leggings?|\bcargos?\b(?! (?:jacket|vest|shirt))/i],
  ['robe', 'Robes et jupes', /裙|\bdress(?:es)?\b|\bskirts?\b/i],
  ['veste', 'Vestes et manteaux', /夹克|外套|大衣|风衣|羽绒|棉服|棉衣|棉袄|冲锋衣|皮衣|西装|西服|马甲|斗篷|jackets?|\bcoats?\b|blazer|parka|puffer|windbreaker|\bbomber\b|\bvests?\b|\bgilet\b|trench/i],
  ['pull', 'Pulls', /毛衣|针织|开衫|羊毛衫|羊绒衫|sweaters?\b|\bknit|cardigans?|pullover|jumper/i],
  ['sweat', 'Sweats', /卫衣|连帽|帽衫|hoodies?|sweatshirts?|\bhooded\b|zip[- ]?up/i],
  ['chemise', 'Chemises', /衬衫|衬衣|(?<!t[- ]?)(?<!sweat)(?<!polo )\bshirts?\b/i],
  ['tshirt', 'T-shirts et hauts', /t恤|体恤|短袖|半袖|长袖|亨利衫|背心|打底|上衣|polo|\btees?\b|\bcottas?\b|t[- ]?shirts?|tank tops?|short[- ]sleeve|long[- ]sleeve|\bjerseys?\b|球衣/i],
  ['accessoire', 'Accessoires', /帽|腰带|皮带|项链|戒指|手链|手镯|耳[环钉饰]|眼镜|墨镜|围巾|袜|领带|手套|钥匙扣|挂件|吊坠|手表|腕表|\bbelts?\b|\bcaps?\b|\bhats?\b|beanies?|necklaces?|\brings?\b|bracelets?|earrings?|glasses|scarf|scarves|\bsocks?\b|gloves?|key ?chains?|pendants?|\bwatch(?:es)?\b/i],
  // Beaucoup de vendeurs écrivent juste « 拉链 » (zip) pour un sweat zippé.
  ['sweat', 'Sweats', /拉链|\bzip(?:per)?\b/i],
  // Et juste « 牛仔 » (denim) ou « 红边布 » (toile selvedge) pour un jean.
  ['jean', 'Jeans', /牛仔|红边布|赤耳|\bdenim\b|selvedge/i],
];

export const AUTRE = 'autre';
export const NOMS_TYPES = { ...Object.fromEntries(REGLES.map(([id, nom]) => [id, nom])), [AUTRE]: 'Autres' };

/** @param {{zh?: string, en?: string}} titre */
export function typeArticle({ zh = '', en = '' } = {}) {
  for (const texte of [zh, en]) {
    if (!texte) continue;
    const regle = REGLES.find(([, , motif]) => motif.test(texte.trim()));
    if (regle) return regle[0];
  }
  return AUTRE;
}

/** « jacket », « T恤 », « 鞋子 » : le nom d'un type d'article, pas celui d'une marque. */
export const estUnType = mot => typeArticle({ zh: mot }) !== AUTRE;
