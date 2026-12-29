/**
 * Dans une capture d'écran, retrouve le nom du vendeur, et lui seul.
 *
 * L'écran d'une boutique se ressemble partout : le nom est juste au-dessus des étoiles et du nombre d'abonnés,
 * ou à gauche d'un bouton comme « Suivre » ou « Entrer ». On donne des points à chaque ligne d'après ces repères,
 * on écarte tout ce qui est un bouton, un prix ou une phrase, et on garde la meilleure.
 */
import { LOGO, simplifier } from './noms.js';

const CHINOIS = /[\u3400-\u9fff]/;

/** Ce qui se trouve juste sous le nom d'une boutique : abonnés, note, ancienneté, ville. */
const SOUS_LE_NOM = /粉丝|\d万?粉|关注数|头率|所在地|人关注|综合体验|店铺评分|描述相符|宝贝描述|件宝贝|followers?\b|★|☆{2}|^[^\p{L}]{0,6}[345]\.\d\s*分?(\s|$)/iu;
/** Ce qui se trouve à droite du nom : bouton pour suivre ou entrer, dernière connexion. */
const A_DROITE = /^[+＋十]?\s*(已)?(关注|订阅)(店铺)?$|^(进店|进入店铺|进店逛逛|进店看看|去店铺|去逛逛|逛店铺)\s*[>＞›]?$|(\d+\s*(分钟|小时|天|个?月)前|刚刚|昨天|今天)(登录|来过|在线)|^(交易成功|卖家已发货|待发货|待收货|已签收|等待卖家发货)$|^[+＋]?\s*follow(ing)?$|^(visit|enter)( shop| store)?$/i;
const ETIQUETTE = /^(?:seller|shop|store|seller name|shop name|store name|vendeur|boutique|magasin|nom du vendeur|店铺(?:名称?)?|卖家|掌柜|商家|店名)\s*[:：]\s*(.+)$/i;

/** Boutons, rubriques et slogans des applis : jamais un nom de vendeur. */
const DECOR = new Set(`
首页 主页 全部 全部宝贝 全部商品 宝贝 商品 宝贝分类 商品分类 分类 新品 新品上架 上新 动态 活动 会员 直播 口碑 店铺 天猫 淘宝 淘宝直播 微店 微店app 打开app 去app 微信 微信支付
搜索 登录 注册 登录注册 客服 在线客服 联系客服 联系卖家 购物车 加入购物车 立即购买 马上抢 收藏 收藏店铺 分享 去分享 关注 已关注 粉丝 进店 进入店铺 进店逛逛 进店看看 去逛逛 逛店铺
评价 宝贝评价 商品评价 查看全部 查看全部简介 查看更多 更多 详情 宝贝详情 商品详情 推荐 店铺推荐 本店推荐 掌柜推荐 猜你喜欢 看了又看 为你推荐 秒杀 秒杀专区 限时秒杀 限时促销 爆款推荐 热卖商品 热销榜单 热卖推荐 店铺热卖 店铺公告 店铺简介
领券 领取 优惠券 优惠 立即使用 立即领取 我的 消息 订单 综合 销量 价格 筛选 现货 预售 设计控 服务保障 企业店铺 品牌店铺 金牌卖家 金牌店铺 正品保障 正品保证 兑换商品 超值券包 限定商品 全店通用 app全场通用
本周 今日 今日上新 更多同款低价 没有更多了 ai导购 逛逛 视频 图文 关注店铺 印象 店铺印象 榜单 穿搭 好物 同款 发现 购物 数码 女装 男装 男鞋 女鞋 鞋靴 箱包 配饰 短袖 长袖 卫衣 外套 裤子 牛仔裤 衬衫 毛衣 帽子 短裤 T恤
search follow following effect greenscreen addcomment howtobuy findrelatedcontent addtocart buynow taobao weidian tmall tiktok kakobuy live home cart shop store seller more reply share message messages profile inbox friends foryou
`.trim().split(/\s+/).map(simplifier));

/** Prix, quantités, dates, livraison, phrases, mots-dièse, réactions TikTok… */
const BRUIT = [
  /[¥￥€$]\s*\d|\d\s*[¥￥€$元]|^cny\b/i,
  /\d\s*[+＋]?\s*(人付款|人在说|人想要|件|次|条|人|折|笔|万|千|百|%)|已售|销量|付款|包邮|满\s*\d|减\s*\d|直降|到手价|秒杀价|券后|原价|成功|下单/,
  /^\d{1,2}[:：]\d{2}|\d{1,2}[-/月]\d{1,2}日?$|年老店|\d\s*(分钟|小时|天)前/,
  /#|@|https?:|www\.|\.com\b/i,
  /^[\d\s.,:+*/%()|·-]+[kmw万]?$/i,
  /[，。！？；、“”"]|[,!?;]\s*[\u3400-\u9fff]/,
  /发货|退货|退款|运费|快递|物流|宝贝质量|好评|回头客|欢迎光临|本店|客服|假冒|唯一一家|正常发|老板力荐|口碑|必买|畅销|限时|促销|抢购|热销|推荐|专区|公告|店铺宝贝/,
  /find related|add comment|comment…|green screen|original sound|son original|related content|shipping|platform:|colou?r:|size:|warehouse/i,
];

/** Fins de nom habituelles des boutiques chinoises. */
const FIN_SURE = /(旗舰店|专卖店|专营店|官方店|工作室|小店|店铺|店|铺|馆|阁|坊|商行|商城|商场|百货|仓库?|studio|store|shop|club|vintage|archive|made|出品|小铺)$/i;
const FIN_POSSIBLE = /(服饰|服装|潮牌|潮流|男装|女装|鞋柜|鞋业|外贸|代购|严选|优选|甄选|精选|特卖|专案|之家|家|社|屋|记|衣|帮|号|生活)$/;

/** « 1754粉丝 » est un repère, mais pas une phrase du vendeur qui parle de ses 粉丝. */
const estRepere = texte => /\d|★/.test(texte) && (texte.match(/[\u3400-\u9fff]/g) ?? []).length <= 14;

const milieu = l => l.y + l.h / 2;

/** Le logo d'une plateforme, reconnu à sa couleur par le lecteur, ou écrit tout seul à côté du nom. */
const estLogo = l => !!l.logo || (CHINOIS.test(l.texte) && LOGO.test(l.texte));

/** « 1. », « ② », « 3、 » devant chaque nom : une liste de vendeurs. */
const NUMERO = /^\s*(?:\d{1,2}\s*[.、)）:：]|[①-⑳])\s*(?=[^\d\s])/;

/** Retire ce qui entoure le nom : icônes prises pour des lettres, flèche, dernière connexion, points de suspension. */
export function nettoyerNom(texte) {
  return texte
    .replace(NUMERO, '')
    .replace(/[·•●・\s]*(\d+\s*(分钟|小时|天|个?月)前|刚刚|昨天|今天)(登录|来过|在线).*$/, '')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{Nd}（(【[]+|(?:\.{2,}|…|．{2,})\s*$/gu, '')
    .replace(/[^\p{L}\p{Nd}）)】\]!！+&'’]+$/u, '')
    .replace(/(?<=[\u3400-\u9fff)）】])\s+\S$/u, '') // une petite icône à droite du nom
    .replace(/(?<=[\u3400-\u9fff)）】])\s*[\p{Script=Greek}\p{Script=Cyrillic}]$/u, '') // un emoji pris pour une lettre rare
    // Une parenthèse coupée par le bord de l'écran : ce n'est plus le nom, mais un bout de message aux clients.
    .replace(/^(.{2,}?)\s*[（(【[][^）)】\]]*$/u, '$1')
    .replace(/^[（(【[](?=[^）)】\]]*$)/u, '')
    .trim();
}

const LATIN = String.raw`[\p{Script=Latin}\d]`;
const FIN_LATINE = new RegExp(LATIN + '$', 'u');
const DEBUT_LATIN = new RegExp('^' + LATIN, 'u');

/** Deux textes d'une autre couleur ne font pas un même nom : l'un des deux est un logo ou un bouton. */
const memeEncre = (a, b) => !a.encre || !b.encre || Math.max(...a.encre.map((v, k) => Math.abs(v - b.encre[k]))) <= 80;

/** `b` est-il la suite de `a` : juste à droite, sur la même rangée, dans la même taille, après une simple espace ? */
function seSuivent(a, b) {
  if (!memeEncre(a, b)) return false;
  const h = Math.max(a.h, b.h);
  const ecart = b.x - a.x - a.l;
  return Math.abs(ecart) <= 0.5 * h && Math.abs(milieu(a) - milieu(b)) <= 0.2 * h && Math.abs(a.h - b.h) <= 0.2 * h
    && (FIN_LATINE.test(a.texte) || DEBUT_LATIN.test(b.texte));
}

/** Un nom de plusieurs mots est parfois lu en morceaux, « FOX » puis « STORE » : on les recolle. Pas avec le bouton d'à côté. */
function recoller(lignes) {
  const seule = l => estLogo(l) || estBruit(l.texte) || SOUS_LE_NOM.test(l.texte) || A_DROITE.test(l.texte);
  const reste = lignes.filter(l => !seule(l)).sort((a, b) => a.x - b.x);
  const entieres = lignes.filter(seule);
  while (reste.length) {
    let ligne = reste.shift();
    for (let i = reste.findIndex(l => seSuivent(ligne, l)); i >= 0; i = reste.findIndex(l => seSuivent(ligne, l))) {
      const [suite] = reste.splice(i, 1);
      const y = Math.min(ligne.y, suite.y);
      ligne = { texte: `${ligne.texte} ${suite.texte}`, sur: Math.min(ligne.sur, suite.sur), x: ligne.x, y, l: suite.x + suite.l - ligne.x, h: Math.max(ligne.y + ligne.h, suite.y + suite.h) - y };
    }
    entieres.push(ligne);
  }
  return entieres.sort((a, b) => milieu(a) - milieu(b) || a.x - b.x);
}

const estDecor = texte => DECOR.has(simplifier(texte));
const estBruit = texte => BRUIT.some(r => r.test(texte));

function mediane(nombres) {
  const t = [...nombres].sort((a, b) => a - b);
  return t.length ? t[t.length >> 1] : 0;
}

/** Donne des points à une ligne. `null` : ce n'est sûrement pas un nom. */
function noter(ligne, contexte) {
  if (estLogo(ligne)) return null;
  const { reperes, boutons, prix, numerotees, taille } = contexte;
  const texte = ligne.texte;
  const etiquette = texte.match(ETIQUETTE);
  const nom = nettoyerNom(etiquette ? etiquette[1] : texte);
  const longueur = [...nom].length;
  if (longueur < 2 || longueur > 28 || !/\p{L}{2}|[\u3400-\u9fff]/u.test(nom)) return null;
  if (estDecor(nom) || (!etiquette && (estBruit(texte) || SOUS_LE_NOM.test(texte) || A_DROITE.test(texte)))) return null;

  let points = etiquette ? 8 : numerotees.includes(ligne) ? 1.5 : 0;
  // Les abonnés ou la note juste en dessous, alignés avec le nom.
  const dessous = reperes
    .filter(r => Math.abs(r.x - ligne.x) <= 1.5 * ligne.h && milieu(r) > milieu(ligne))
    .map(r => (r.y - ligne.y - ligne.h) / ligne.h)
    .filter(ecart => ecart < 2.4);
  if (dessous.length) points += 6 - Math.max(0, Math.min(...dessous));
  // Le bouton « Suivre » ou « Entrer » sur la même rangée, à droite.
  if (boutons.some(b => b.x > ligne.x + ligne.l * 0.6 && Math.abs(milieu(b) - milieu(ligne)) <= 1.3 * ligne.h)) points += 3;
  // Juste au-dessus d'un prix : c'est le titre d'un article.
  if (prix.some(p => Math.abs(p.x - ligne.x) <= ligne.h && p.y > ligne.y && p.y - ligne.y - ligne.h <= 1.6 * ligne.h)) points -= 6;

  if (FIN_SURE.test(nom)) points += 2.5;
  else if (FIN_POSSIBLE.test(nom)) points += 1.5;
  if (CHINOIS.test(nom)) points += 1;
  points += Math.max(0, Math.min(1.5, ligne.h / taille - 1));
  if (longueur > 16) points -= 2;
  if (ligne.sur < 0.6) points -= 4;
  else if (ligne.sur < 0.85) points -= 1;
  return { nom, points, ligne };
}

/** Titres d'articles visibles : ils aident à retrouver la boutique, car Taobao ne se laisse pas chercher par nom de vendeur. */
function titresVisibles(lignes, { prix }, exclue) {
  const possible = l => l !== exclue && !estBruit(l.texte) && !estDecor(l.texte) && !SOUS_LE_NOM.test(l.texte) && [...simplifier(l.texte)].length >= 4;
  const alignee = (l, sous) => Math.abs(l.x - sous.x) <= 1.2 * l.h && l.y < sous.y;
  const titres = [];
  for (const p of prix) {
    const [derniere] = lignes.filter(l => possible(l) && alignee(l, p) && p.y - l.y - l.h <= 1.8 * l.h).sort((a, b) => b.y - a.y);
    if (!derniere) continue;
    const debut = lignes.find(l => possible(l) && alignee(l, derniere) && derniere.y - l.y - l.h <= 0.5 * l.h && Math.abs(l.h - derniere.h) <= 0.3 * l.h);
    titres.push(((debut?.texte ?? '') + derniere.texte).replace(/(\.{2,}|…).*$/, '').trim());
  }
  return [...new Set(titres)].filter(t => [...simplifier(t)].length >= 4).sort((a, b) => b.length - a.length).slice(0, 4);
}

/** Toutes les lignes qui pourraient être un nom, la meilleure d'abord. */
export function classer(lignes) {
  const numerotees = lignes.filter(l => NUMERO.test(l.texte));
  const contexte = {
    reperes: lignes.filter(l => SOUS_LE_NOM.test(l.texte) && estRepere(l.texte)),
    boutons: lignes.filter(l => A_DROITE.test(l.texte)),
    prix: lignes.filter(l => /[¥￥]\s*\d|^\d+(\.\d+)?元|秒杀价|券后|到手价/.test(l.texte)),
    numerotees: numerotees.length > 1 ? numerotees : [],
    taille: mediane(lignes.map(l => l.h)) || 1,
  };
  // Dans une liste numérotée, les vendeurs se valent : on garde leur ordre.
  const rang = n => (contexte.numerotees.includes(n.ligne) ? Math.round(n.points / 2) * 2 : n.points);
  const notes = lignes.map(l => noter(l, contexte)).filter(Boolean).sort((a, b) => rang(b) - rang(a) || a.ligne.y - b.ligne.y);
  return { notes, contexte };
}

/** Trop long pour l'écran, le nom finit par des points de suspension. Coupé dans une parenthèse, il est quand même entier. */
const COUPE = /(\.{2,}|…|．{2,})\s*$/;
const PARENTHESE_OUVERTE = /.{2}[（(【[][^）)】\]]*$/;
const ASSEZ_SUR = 3;
const TRES_SUR = 6;

/**
 * Rend le nom du vendeur (`null` si rien n'y ressemble vraiment), les textes à toucher si ce n'est pas le bon,
 * et quelques titres d'articles pour aider la recherche.
 * @param {{ texte: string, sur: number, x: number, y: number, l: number, h: number }[]} lues
 * @returns {{ nom: string | null, choix: { nom: string, zone: object, coupe: boolean, sur: boolean, principal: boolean }[], titres: string[] }}
 */
export function comprendre(lues) {
  const lignes = recoller(lues);
  const { notes, contexte } = classer(lignes);
  const [premier] = notes;
  // Un petit bout découpé, ou un seul texte chinois sur une photo : pas de repère autour, mais pas de doute non plus.
  const chinois = notes.filter(n => CHINOIS.test(n.nom));
  const evident = premier?.points >= 0 && (lignes.length <= 4 || (chinois.length === 1 && chinois[0] === premier && !contexte.prix.length));
  let trouve = premier?.points >= ASSEZ_SUR || evident ? premier : null;
  // Un seul texte, une fois le logo mis de côté : c'est lui que tu as découpé, même si le nom contient un mot des applis.
  const [seule, ...encore] = lignes.filter(l => !estLogo(l));
  if (!premier && seule && !encore.length && !contexte.prix.length && !estDecor(seule.texte)) {
    const nom = nettoyerNom(seule.texte);
    if (/\p{L}{2}/u.test(nom) && [...nom].length <= 28) trouve = { nom, points: 0, ligne: seule };
  }
  const choix = lignes.map(ligne => {
    const principal = ligne === trouve?.ligne;
    return {
      nom: principal ? trouve.nom : nettoyerNom(ligne.texte.match(ETIQUETTE)?.[1] ?? ligne.texte),
      zone: { x: ligne.x, y: ligne.y, l: ligne.l, h: ligne.h },
      coupe: COUPE.test(ligne.texte) && !PARENTHESE_OUVERTE.test(ligne.texte),
      sur: !principal || trouve.points >= TRES_SUR,
      principal,
    };
  }).filter((n, i) => !estLogo(lignes[i]) && /\p{L}/u.test(n.nom) && [...n.nom].length >= 2);
  return { nom: trouve?.nom ?? null, choix, titres: titresVisibles(lignes, contexte, trouve?.ligne) };
}
