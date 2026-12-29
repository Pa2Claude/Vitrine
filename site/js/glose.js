/**
 * Petit dictionnaire de mode chinois → français.
 *
 * Il sert à deux choses quand la vraie traduction n'est pas (encore) là :
 *   - donner un titre compréhensible, du style « Veste · noir · délavé » ;
 *   - permettre de chercher « noir » ou « laine » dans une boutique en chinois.
 */
import { remplacerMarques, separerMarque } from './marques.js';

const PIECES = {
  牛仔短裤: 'short en jean', 牛仔夹克: 'veste en jean', 牛仔外套: 'veste en jean', 牛仔衬衫: 'chemise en jean', 牛仔裙: 'jupe en jean',
  牛仔裤: 'jean', 工装裤: 'pantalon cargo', 休闲裤: 'pantalon décontracté', 运动裤: 'jogging', 卫裤: 'jogging', 西裤: 'pantalon de costume',
  皮裤: 'pantalon en cuir', 长裤: 'pantalon', 短裤: 'short', 内裤: 'sous-vêtement', 裤子: 'pantalon', 裤: 'pantalon',
  羽绒服: 'doudoune', 棉服: 'veste matelassée', 棉衣: 'veste matelassée', 冲锋衣: 'veste imperméable', 风衣: 'trench', 大衣: 'manteau',
  皮衣: 'veste en cuir', 夹克: 'veste', 外套: 'veste', 西装: 'veste de costume', 西服: 'costume', 马甲: 'gilet sans manches',
  连帽卫衣: 'sweat à capuche', 拉链卫衣: 'sweat zippé', 卫衣: 'sweat', 毛衣: 'pull', 针织衫: 'pull en maille', 开衫: 'cardigan', 羊毛衫: 'pull en laine',
  衬衫: 'chemise', 衬衣: 'chemise', T恤: 't-shirt', t恤: 't-shirt', 短袖: 't-shirt manches courtes', 长袖: 'haut manches longues', 背心: 'débardeur', 上衣: 'haut',
  连衣裙: 'robe', 半身裙: 'jupe', 套装: 'ensemble', 球衣: 'maillot',
  拖鞋: 'claquettes', 凉鞋: 'sandales', 运动鞋: 'baskets', 板鞋: 'baskets', 皮鞋: 'chaussures en cuir', 靴子: 'bottes', 长靴: 'bottes', 短靴: 'bottines', 鞋: 'chaussures',
  双肩包: 'sac à dos', 背包: 'sac à dos', 斜挎包: 'sac bandoulière', 单肩包: "sac à l'épaule", 手提包: 'sac à main', 托特包: 'sac cabas', 钱包: 'portefeuille', 腰包: 'banane',
  棒球帽: 'casquette', 鸭舌帽: 'casquette', 渔夫帽: 'bob', 毛线帽: 'bonnet', 针织帽: 'bonnet', 冷帽: 'bonnet', 帽子: 'chapeau',
  腰带: 'ceinture', 皮带: 'ceinture', 项链: 'collier', 戒指: 'bague', 手链: 'bracelet', 手镯: 'bracelet', 耳环: "boucles d'oreilles", 耳钉: "boucles d'oreilles",
  墨镜: 'lunettes de soleil', 眼镜: 'lunettes', 围巾: 'écharpe', 袜子: 'chaussettes', 袜: 'chaussettes', 领带: 'cravate', 手套: 'gants', 钥匙扣: 'porte-clés', 手表: 'montre',
  平角裤: 'boxer', 雷锋帽: 'chapka', 挎包: 'sac bandoulière', 飞行员夹克: 'bomber', 背带裤: 'salopette', 冲锋裤: 'pantalon imperméable',
  长牛仔: 'jean', 短牛仔: 'short en jean', 亨利衫: 't-shirt henley', 连帽衫: 'sweat à capuche', 帽衫: 'sweat à capuche', 体恤: 't-shirt', 半袖: 't-shirt manches courtes',
  五分裤: 'bermuda', 赛车服: 'veste de course', 马丁靴: 'bottes', 遮阳帽: 'casquette',
  牛仔: 'jean', 拉链: 'zip',
};

const DETAILS = {
  深蓝: 'bleu foncé', 浅蓝: 'bleu clair', 天蓝: 'bleu ciel', 藏青: 'bleu marine', 宝蓝: 'bleu roi', 蓝: 'bleu',
  纯黑: 'noir uni', 纯白: 'blanc uni', 黑白: 'noir et blanc', 黑: 'noir', 米白: 'blanc cassé', 白: 'blanc', 深灰: 'gris foncé', 浅灰: 'gris clair', 灰: 'gris',
  酒红: 'bordeaux', 暗红: 'rouge foncé', 红: 'rouge', 粉: 'rose', 军绿: 'vert militaire', 墨绿: 'vert foncé', 绿: 'vert', 黄: 'jaune', 橙: 'orange', 紫: 'violet',
  卡其: 'kaki', 咖啡: 'marron', 咖色: 'marron', 棕: 'marron', 褐: 'marron', 杏色: 'beige', 米色: 'beige', 银: 'argenté', 金色: 'doré', 迷彩: 'camouflage',
  水洗: 'délavé', 做旧: 'vieilli', 复古: 'rétro', 破洞: 'troué', 破坏: 'abîmé', 破烂: 'abîmé', 磨边: 'bords effilochés', 毛边: 'bords effilochés', 刺绣: 'brodé', 印花: 'imprimé',
  拼接: 'empiècements', 解构: 'déstructuré', 条纹: 'rayé', 格子: 'à carreaux', 格纹: 'à carreaux', 豹纹: 'léopard', 字母: 'lettres', 纯色: 'uni', 涂鸦: 'graffiti',
  宽松: 'ample', 阔腿: 'jambe large', 直筒: 'coupe droite', 弯刀: 'jambe courbée', 喇叭: 'évasé', 微喇: 'légèrement évasé', 修身: 'ajusté', 紧身: 'moulant', 短款: 'court', 长款: 'long', 廓形: 'coupe large',
  高腰: 'taille haute', 低腰: 'taille basse', 加绒: 'doublé polaire', 加厚: 'épais', 厚重: 'épais', 重磅: 'épais', 超重: 'très épais', 薄款: 'léger', 轻薄: 'léger',
  连帽: 'à capuche', 高领: 'col roulé', 圆领: 'col rond', V领: 'col V', 翻领: 'col rabattu', 立领: 'col montant', 双头拉链: 'double zip', 拉链: 'zippé', 纽扣: 'à boutons', 夹棉: 'matelassé',
  纯棉: 'coton', 全棉: 'coton', 羊毛: 'laine', 羊绒: 'cachemire', 马海毛: 'mohair', 羊羔绒: 'sherpa', 麂皮: 'daim', 真皮: 'cuir', 牛皮: 'cuir', 头层: 'pleine fleur', 皮革: 'cuir', 华夫格: 'gaufré',
  灯芯绒: 'velours côtelé', 丝绒: 'velours', 亚麻: 'lin', 丝绸: 'soie', 真丝: 'soie', 尼龙: 'nylon', 防水: 'imperméable', 羽绒: 'duvet', 赤耳: 'selvedge', 原牛: 'denim brut', 竹节: 'denim irrégulier', 丹宁: 'denim',
  男女同款: 'mixte', 情侣: 'mixte', 中性: 'mixte', 女款: 'femme', 女士: 'femme', 男款: 'homme', 男士: 'homme', 儿童: 'enfant',
  春季: 'printemps', 夏季: 'été', 秋季: 'automne', 冬季: 'hiver', 春夏: 'printemps-été', 秋冬: 'automne-hiver',
  反光: 'réfléchissant', 毛绒: 'peluche', 机车: 'style motard', 口袋: 'poches', 系带: 'à lacets', 防风: 'coupe-vent', 飞行员: 'style aviateur',
  渐变: 'dégradé', 撞色: 'bicolore', 拼色: 'bicolore', 双色: 'bicolore', 褶皱: 'plissé', 镂空: 'ajouré', 网眼: 'mesh', 标语: 'slogan', 火焰: 'flammes', 骷髅: 'tête de mort',
  十字架: 'croix', 十字: 'croix', 蝴蝶: 'papillon', 玫瑰: 'roses', 蕾丝: 'dentelle', 铆钉: 'clous', 链条: 'chaînes', 金属: 'métal', 涂层: 'enduit', 泼墨: 'éclaboussures', 扎染: 'tie-dye',
  贴布: 'patchs', 补丁: 'patchs', 不规则: 'asymétrique', 不对称: 'asymétrique', 提花: 'jacquard', 绗缝: 'matelassé', 抓绒: 'polaire', 摇粒绒: 'polaire', 红边: 'selvedge',
  尖刺: 'à pointes', 炒色: 'délavé', 花灰: 'gris chiné', 铁灰: 'gris acier', 佛祖: 'bouddha', 鲨鱼: 'requin', 人像: 'portrait', 徽章: 'badges', 勋章: 'médailles', 天使: 'ange', 恶魔: 'démon', 战马: 'cheval', 樱花: 'fleurs de cerisier',
  星月: 'lune et étoiles', 月星: 'lune et étoiles', 星星: 'étoiles', 足球: 'football', 赛车: 'course auto', 数字: 'chiffres', 贴纸: 'stickers', 手绘: 'peint à la main', 绣花: 'brodé', 泥染: 'teint', 染色: 'teint', 纹理: 'texturé', 刷蜡: 'enduit',
  假两件: 'effet deux pièces', 双面穿: 'réversible', 双面: 'réversible', 双排扣: 'double boutonnage', 插肩: 'manches raglan', 针织: 'maille', 马毛: 'crin de cheval', 飘带: 'rubans', 抽绳: 'cordon', 针扣: 'boucle à ardillon',
  长檐: 'longue visière', 束脚: 'bas resserré', 拖地: 'très long', 高弹: 'extensible', 弹力: 'extensible', 保暖: 'chaud',
  日本限定: 'édition limitée Japon', 限定: 'édition limitée', 现货: 'en stock', 定制: 'sur commande', 预售: 'précommande', 清仓: 'déstockage', 街头: 'street', 简约: 'simple', 重工: 'très travaillé', 联名: 'collab',
};

/** Ambiances : utiles pour chercher, affichées seulement s'il reste de la place. */
const STYLES = {
  休闲: 'décontracté', 运动: 'sport', 工装: 'workwear', 嘻哈: 'hip-hop', 朋克: 'punk', 高街: 'streetwear', 机能: 'technique', 英式: 'style anglais', 日系: 'style japonais', 韩版: 'style coréen', 校服: 'style uniforme', 美式: 'style américain',
};

/** Mots de vendeur qui n'apprennent rien sur l'article. */
const BRUIT = /同款|新款|爆款|版型|风格|潮牌|潮流|男潮|女潮|高质量|高品质|质量|小众|设计|百搭|经典|系列|客户|跨境|欧美|人们|打底/g;

/** Même chose pour les titres anglais. Il ne sert qu'à la recherche : l'anglais reste affiché s'il n'y a pas de traduction. */
const ANGLAIS = [
  ['jeans?|denim pants', 'jean'], ['denim', 'jean'], ['cargo', 'cargo'], ['pants|trousers', 'pantalon'], ['sweatpants|joggers?|track pants', 'jogging'], ['shorts|jorts', 'short'], ['leggings', 'legging'],
  ['jackets?', 'veste blouson'], ['down|puffer|padded', 'doudoune'], ['coats?|overcoat', 'manteau'], ['trench', 'trench'], ['windbreaker', 'coupe-vent'], ['bomber', 'bomber'], ['blazer', 'veste de costume'], ['vest|gilet', 'gilet'],
  ['hoodies?|hoody|hooded', 'sweat à capuche'], ['sweatshirts?|crew ?neck', 'sweat'], ['zip(?:per)?|zip-up', 'zip zippé'], ['sweaters?|knitwear|pullover|jumper', 'pull'], ['cardigans?', 'cardigan'], ['knit(?:ted)?', 'maille'],
  ['t-?shirts?|tees?', 't-shirt'], ['shirts?', 'chemise'], ['polo', 'polo'], ['long[- ]sleeved?', 'manches longues'], ['short[- ]sleeved?', 'manches courtes'], ['tank tops?', 'débardeur'], ['jerseys?', 'maillot'], ['tops?', 'haut'],
  ['dress(?:es)?', 'robe'], ['skirts?', 'jupe'], ['tracksuit|two-piece|sets?|suits?', 'ensemble costume'], ['underwear|boxers?|briefs?', 'sous-vêtement caleçon'],
  ['sneakers?|trainers', 'baskets'], ['shoes?', 'chaussures'], ['boots?', 'bottes'], ['loafers?', 'mocassins'], ['slippers?|slides?', 'claquettes chaussons'], ['sandals?', 'sandales'],
  ['bags?', 'sac'], ['backpacks?', 'sac à dos'], ['handbags?', 'sac à main'], ['tote', 'sac cabas'], ['wallets?|card ?holder', 'portefeuille'],
  ['belts?', 'ceinture'], ['beanies?', 'bonnet'], ['caps?', 'casquette'], ['hats?', 'chapeau bonnet casquette'], ['necklaces?', 'collier'], ['rings?', 'bague'], ['bracelets?', 'bracelet'], ['earrings?', "boucles d'oreilles"], ['pendants?', 'pendentif'],
  ['sunglasses', 'lunettes de soleil'], ['glasses', 'lunettes'], ['scarf|scarves', 'écharpe'], ['socks?', 'chaussettes'], ['ties?', 'cravate'], ['gloves?', 'gants'], ['key ?chains?', 'porte-clés'], ['watch(?:es)?', 'montre'],
  ['black', 'noir'], ['white', 'blanc'], ['gr[ae]y', 'gris'], ['navy', 'bleu marine'], ['blue', 'bleu'], ['red', 'rouge'], ['burgundy', 'bordeaux'], ['green', 'vert'], ['yellow', 'jaune'], ['pink', 'rose'], ['purple', 'violet'],
  ['brown|coffee', 'marron'], ['beige|apricot', 'beige'], ['khaki', 'kaki'], ['silver', 'argenté'], ['gold(?:en)?', 'doré'], ['camo(?:uflage)?', 'camouflage'],
  ['washed|faded', 'délavé'], ['vintage|retro', 'rétro'], ['distressed|destroyed', 'abîmé'], ['ripped|holes?', 'troué'], ['embroider(?:ed|y)', 'brodé'], ['print(?:ed)?', 'imprimé'], ['striped?|stripes', 'rayé'], ['plaid|checkered', 'à carreaux'],
  ['leopard', 'léopard'], ['loose|oversized?|baggy', 'ample large'], ['wide-?leg', 'jambe large'], ['straight(?:-leg)?', 'coupe droite'], ['flared?', 'évasé'], ['slim|skinny', 'ajusté slim'], ['cropped', 'court'],
  ['cotton', 'coton'], ['wool(?:en)?', 'laine'], ['cashmere', 'cachemire'], ['fleece', 'polaire'], ['leather', 'cuir'], ['suede', 'daim'], ['nylon', 'nylon'], ['waterproof', 'imperméable'], ['corduroy', 'velours côtelé'], ['waffle', 'gaufré'],
].map(([mots, fr]) => [new RegExp(`\\b(?:${mots})\\b`, 'i'), fr]);

const parLongueur = o => Object.entries(o).sort((a, b) => b[0].length - a[0].length);
const LISTE_PIECES = parLongueur(PIECES);
const LISTE_DETAILS = parLongueur(DETAILS);
const LISTE_STYLES = parLongueur(STYLES);

function relever(texte, liste) {
  let reste = texte;
  const trouves = [];
  for (const [zh, fr] of liste) {
    const position = reste.indexOf(zh);
    if (position < 0) continue;
    trouves.push([position, fr, zh.length]);
    reste = reste.replaceAll(zh, '□'.repeat(zh.length));
  }
  // Le terme le plus précis de la liste (« 牛仔裤 » plutôt que « 裤 »).
  const precis = trouves.reduce((a, b) => (b[2] > a[2] || (b[2] === a[2] && b[0] < a[0]) ? b : a), trouves[0])?.[1];
  return { reste, precis, mots: trouves.sort((a, b) => a[0] - b[0]).map(t => t[1]) };
}

const compter = (texte, motif) => texte.match(motif)?.length ?? 0;

function analyserTitre(titre) {
  if (!/[\u4e00-\u9fff]/.test(titre ?? '')) return null;
  const pieces = relever(remplacerMarques(titre).replace(BRUIT, ' '), LISTE_PIECES);
  const details = relever(pieces.reste, LISTE_DETAILS);
  const styles = relever(details.reste, LISTE_STYLES);
  // 色 (« couleur ») et 的 (« de ») ne comptent pas comme des mots inconnus.
  const reconnus = compter(styles.reste, /□/g);
  const couverture = reconnus / (reconnus + compter(styles.reste.replace(/[色的款]/g, ''), /[\u4e00-\u9fff]/g) || 1);
  return { piece: pieces.precis, pieces: pieces.mots, details: details.mots, styles: styles.mots, couverture };
}

const MOTS_MAX = 5;
const motsDuTitre = a => [...new Set([a.piece, ...a.details, ...a.styles])].filter(Boolean);

/** Vrai pour un titre court dont chaque mot est connu : l'abrégé vaut alors mieux qu'une traduction automatique. */
export function gloseComplete(titre) {
  const a = analyserTitre(titre);
  return !!a?.piece && a.couverture === 1 && motsDuTitre(a).length <= MOTS_MAX;
}

/** Vrai si le titre abrégé dit l'essentiel : inutile alors de demander une vraie traduction. */
export function gloseFiable(titre) {
  const a = analyserTitre(titre);
  return !!a?.piece && (a.couverture === 1 || (a.details.length > 0 && a.couverture >= 0.5));
}

/** Tous les mots français reconnus dans un titre chinois ou anglais : ils servent à la recherche dans la boutique. */
export function motsFrancais(titre) {
  const a = analyserTitre(titre);
  if (a) return [...new Set([...a.pieces, ...a.details, ...a.styles])];
  return titre ? ANGLAIS.filter(([motif]) => motif.test(titre)).map(([, fr]) => fr) : [];
}

/** Titre abrégé. Renvoie `null` si on n'a pas reconnu de quoi parle l'article. */
export function titreDeSecours(titre) {
  const a = analyserTitre(titre);
  if (!a || (!a.piece && !a.details.length)) return null;
  const mots = motsDuTitre(a).slice(0, MOTS_MAX);
  const complet = remplacerMarques(titre).replace(/\b(?:ins|OL)\b(?=[\u4e00-\u9fff]|\s|$)/gi, ' ').trim();
  const marque = separerMarque(complet).marque || (complet.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9&*'.\- ]{2,40}|^[A-Z]{2}(?=[\u4e00-\u9fff])/)?.[0].trim() ?? '');
  const phrase = mots[0][0].toUpperCase() + mots.join(' · ').slice(1);
  return marque ? `${marque} · ${phrase}` : phrase;
}
