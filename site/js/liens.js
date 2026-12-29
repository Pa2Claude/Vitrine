/**
 * Reconnaît ce qui est collé dans la barre de recherche.
 * Module partagé par le site et le serveur : il ne fait aucun accès réseau.
 *
 * `analyser(texte)` renvoie un de ces objets :
 *   { type: 'boutique', plateforme, id }
 *   { type: 'article', plateforme, id }
 *   { type: 'court', url }             lien à suivre pour connaître la vraie adresse
 *   { type: 'boutique-nommee', url }   boutique Taobao/Tmall avec un nom au lieu d'un numéro
 *   { type: 'boutique-1688', url }
 *   { type: 'yupoo', url }
 *   { type: 'nombre', id }             numéro seul : boutique ou article, on ne sait pas encore
 *   { type: 'code-taobao' }            code ￥…￥ qui ne s'ouvre que dans l'appli Taobao
 *   { type: 'inconnu', url, hote }
 *   { type: 'nom', texte }
 *   { type: 'vide' }
 */

export const PLATEFORMES = {
  weidian: 'Weidian',
  taobao: 'Taobao',
  1688: '1688',
  xianyu: 'Xianyu',
};

/** Adresse d'origine, quand elle existe publiquement. */
export function lienOrigine(type, plateforme, id) {
  const numero = /^\d+$/.test(id);
  if (type === 'boutique') {
    if (plateforme === 'weidian') return `https://weidian.com/?userid=${id}`;
    if (plateforme === 'taobao') return `https://shop${id}.taobao.com/`;
    return null;
  }
  if (!numero) return null;
  switch (plateforme) {
    case 'weidian': return `https://weidian.com/item.html?itemID=${id}`;
    case 'taobao': return `https://item.taobao.com/item.htm?id=${id}`;
    case '1688': return `https://detail.1688.com/offer/${id}.html`;
    case 'xianyu': return `https://www.goofish.com/item?id=${id}`;
    default: return null;
  }
}

const dansDomaine = (hote, domaine) => hote === domaine || hote.endsWith('.' + domaine);

const DOMAINES_TAOBAO = ['taobao.com', 'tmall.com', 'tmall.hk', 'tb.cn', 'taobao.global'];
const DOMAINES_CONNUS = [
  'weidian.com', 'youshop10.com', 'koudai.com', ...DOMAINES_TAOBAO, '1688.com', 'goofish.com', 'yupoo.com',
  'kakobuy.com', 'cssbuy.com', 'superbuy.com', 'acbuy.com', 'joyagoo.com', 'cnfans.com', 'litbuy.com',
  'hipobuy.com', 'mulebuy.com', 'hoobuy.com', 'oopbuy.com', 'allchinabuy.com', 'sugargoo.com', 'usfans.com',
  'lovegobuy.com', 'orientdig.com', 'wheebuy.com', 'fishgoo.com', 'rizzitgo.com', 'itaobuy.com', 'basetao.com',
  'ootdbuy.com', 'eastmallbuy.com', 'wegobuy.com', 'pandabuy.com', 'hubbuycn.com', 'loongbuy.com', 'gtbuy.com',
];

/** Sous-domaines de Taobao/Tmall qui ne sont pas des noms de boutique. */
const SOUS_DOMAINES_TAOBAO = new Set([
  'www', 'm', 'item', 'detail', 'world', 'intl', 'login', 'market', 'h5', 's', 'list', 'cart', 'ju', 'a', 'g',
  'pages', 'pages-fast', 'main', 'huodong', 'uland', 's.click', 'click', 'store', 'shop', 'guide', 'chaoshi',
  'aff.world', 'chaoshi.detail', 'distributor', 'my', 'trade', 'buy', 'search', 'ai', 'tw', 'hk', 'sg', 'global',
]);

const CLES_ARTICLE = ['itemid', 'item_id', 'id', 'itemnumid', 'item_num_id', 'num_iid', 'offerid', 'goodsid', 'goods_id', 'spuno', 'tid'];
const CLES_PLATEFORME = ['source', 'platform', 'channel', 'shop_type', 'shoptype', 'type', 'goodsplatform', 'plat', 'mall'];

const NOMS_PLATEFORME = {
  weidian: 'weidian', wd: 'weidian', micro: 'weidian',
  taobao: 'taobao', tb: 'taobao', tmall: 'taobao', tm: 'taobao',
  1688: '1688', al: '1688', ali: '1688', ali_1688: '1688', alibaba: '1688',
  xianyu: 'xianyu', goofish: 'xianyu',
};
/** Certains agents remplacent le nom de la plateforme par un chiffre, chacun à sa façon. */
const CODES_AGENTS = {
  'usfans.com': { 1: '1688', 2: 'taobao', 3: 'weidian' },
  'rizzitgo.com': { 1: '1688', 2: 'taobao', 3: 'weidian' },
  'hoobuy.com': { 0: '1688', 1: 'taobao', 2: 'weidian' },
};

const chiffres = v => (/^\d{5,20}$/.test(v ?? '') ? v : null);
const article = (plateforme, id) => ({ type: 'article', plateforme, id });
const boutique = (plateforme, id) => ({ type: 'boutique', plateforme, id });

/** Paramètres de l'adresse, y compris ceux placés après le « # » (certains agents font ça). */
function lireParametres(u) {
  const p = new Map();
  const ajouter = sp => { for (const [k, v] of sp) if (!p.has(k.toLowerCase())) p.set(k.toLowerCase(), v); };
  ajouter(u.searchParams);
  const debut = u.hash.indexOf('?');
  if (debut >= 0) ajouter(new URLSearchParams(u.hash.slice(debut + 1)));
  return p;
}

const premier = (p, cles) => { for (const c of cles) { const v = chiffres(p.get(c)); if (v) return v; } return null; };

/** Une adresse peut en contenir une autre, parfois encodée plusieurs fois. */
function adresseDedans(valeur, profondeur) {
  let v = valeur;
  for (let i = 0; i < 4; i++) {
    if (/^https?:\/\//i.test(v) || /^(?:[\w-]+\.)*(?:weidian|taobao|tmall|1688|youshop10)\.com\//i.test(v)) {
      const r = reconnaitreUrl(v, profondeur + 1);
      return r && r.type !== 'inconnu' ? r : null;
    }
    let suite;
    try { suite = decodeURIComponent(v); } catch { return null; }
    if (suite === v) return null;
    v = suite;
  }
  return null;
}

function reconnaitreWeidian(u, hote, p) {
  const chemin = u.pathname;
  const produit = premier(p, ['itemid', 'item_id']) ?? chemin.match(/^\/(?:i|item)\/(\d{6,})/)?.[1];
  if (produit) return article('weidian', produit);
  const id = premier(p, ['userid', 'user_id', 'shopid', 'shop_id'])
    ?? hote.match(/^shop(\d{5,})\./)?.[1]
    ?? chemin.match(/^\/(?:s|shop)\/(\d{6,})/)?.[1];
  if (id) return boutique('weidian', id);
  return { type: 'court', url: u.href };
}

function reconnaitreTaobao(u, hote, p, profondeur) {
  if (dansDomaine(hote, 'tb.cn')) return { type: 'court', url: u.href };

  const jeton = p.get('mi_id');
  if (jeton && /^[\w-]{20,160}$/.test(jeton)) return article('taobao', jeton);

  const lieu = hote + u.pathname;
  const produit = premier(p, ['id', 'itemid', 'item_id', 'itemnumid', 'item_num_id', 'num_iid']);
  if (produit && /item|detail/i.test(lieu)) return article('taobao', produit);
  const dansChemin = u.pathname.match(/\/item\/(\d{6,})\.htm/)?.[1] ?? u.pathname.match(/^\/i(\d{6,})\.htm/)?.[1];
  if (dansChemin) return article('taobao', dansChemin);

  const id = hote.match(/^shop(\d{5,})\./)?.[1] ?? premier(p, ['shop_id', 'shopid']);
  if (id) return boutique('taobao', id);

  for (const cle of ['h5url', 'url', 'redirecturl', 'redirect_url', 'target', 'outerurl', 'tkurl']) {
    const r = p.has(cle) && adresseDedans(p.get(cle), profondeur);
    if (r) return r;
  }

  const sousDomaine = hote.replace(/\.(?:m\.|world\.)?(?:taobao\.com|tmall\.com|tmall\.hk|taobao\.global)$/, '');
  const nomme = sousDomaine !== hote && !SOUS_DOMAINES_TAOBAO.has(sousDomaine) && /^[a-z0-9-]+$/.test(sousDomaine);
  if (nomme || premier(p, ['user_id', 'user_number_id', 'seller_id', 'sellerid'])) {
    return { type: 'boutique-nommee', url: u.href };
  }
  return { type: 'court', url: u.href };
}

function reconnaitreAgent(u, hote, p) {
  const chemin = u.pathname;
  if (dansDomaine(hote, 'cssbuy.com')) {
    const m = chemin.match(/\/item-(?:(micro|1688|taobao)-)?(\d{6,})/i);
    if (m) return article(NOMS_PLATEFORME[m[1]?.toLowerCase()] ?? 'taobao', m[2]);
  }
  const codes = Object.entries(CODES_AGENTS).find(([d]) => dansDomaine(hote, d))?.[1] ?? {};
  const nommer = code => NOMS_PLATEFORME[String(code ?? '').toLowerCase()] ?? codes[code] ?? null;
  const plateforme = CLES_PLATEFORME.map(c => nommer(p.get(c))).find(Boolean) ?? null;

  const idBoutique = premier(p, ['shopid', 'shop_id']);
  if (idBoutique && plateforme) return boutique(plateforme, idBoutique);

  const m = chemin.match(/\/(?:products?|goods|items?|details?)\/(?:details?\/)?([a-z0-9_]+)\/(\d{6,})/i);
  if (m) return nommer(m[1]) ? article(nommer(m[1]), m[2]) : { type: 'nombre', id: m[2] };

  const id = premier(p, CLES_ARTICLE);
  if (id) return plateforme ? article(plateforme, id) : { type: 'nombre', id };
  return null;
}

/** Reconnaît une adresse. Renvoie `null` si ce n'est pas une adresse valide. */
export function reconnaitreUrl(brut, profondeur = 0) {
  if (profondeur > 5) return null;
  let u;
  try { u = new URL(/^https?:\/\//i.test(brut) ? brut : 'https://' + brut); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const hote = u.hostname.toLowerCase().replace(/^(?:www|m)\./, '');
  const p = lireParametres(u);

  if (['weidian.com', 'youshop10.com', 'koudai.com'].some(d => dansDomaine(hote, d))) return reconnaitreWeidian(u, hote, p);
  if (dansDomaine(hote, 'goofish.com') || hote === '2.taobao.com') {
    const id = premier(p, ['id', 'itemid']);
    return id ? article('xianyu', id) : { type: 'inconnu', url: u.href, hote };
  }
  if (DOMAINES_TAOBAO.some(d => dansDomaine(hote, d))) return reconnaitreTaobao(u, hote, p, profondeur);
  if (dansDomaine(hote, '1688.com')) {
    const id = u.pathname.match(/\/offer\/(\d{6,})/)?.[1] ?? premier(p, ['offerid', 'id']);
    if (id) return article('1688', id);
    return hote === 'qr.1688.com' ? { type: 'court', url: u.href } : { type: 'boutique-1688', url: u.href };
  }

  // Yupoo, agents et sites de partage : l'adresse du produit est souvent cachée dans le lien.
  for (const v of p.values()) {
    const r = adresseDedans(v, profondeur);
    if (r) return r;
  }
  if (dansDomaine(hote, 'yupoo.com')) return { type: 'yupoo', url: u.href };
  return reconnaitreAgent(u, hote, p) ?? { type: 'inconnu', url: u.href, hote };
}

/** Trouve les adresses dans un texte, même collées à des caractères chinois. */
export function extraireAdresses(texte) {
  const adresses = [...texte.matchAll(/https?:\/\/[^\s"'<>\\^`{|}\u2000-\u206f\u2e80-\uffff]+/gi)].map(m => m[0]);
  if (!adresses.length) {
    for (const m of texte.matchAll(/(?:^|[^\w.@-])((?:[a-z0-9-]+\.)+[a-z]{2,6}(?:[/?#][^\s"'<>\u2e80-\uffff]*)?)/gi)) {
      const hote = m[1].split(/[/?#]/)[0].toLowerCase();
      if (DOMAINES_CONNUS.some(d => dansDomaine(hote, d))) adresses.push(m[1]);
    }
  }
  return adresses.map(a => a.replace(/[.,;:!?)\]]+$/, ''));
}

export function analyser(saisie) {
  const texte = String(saisie ?? '').trim();
  if (!texte) return { type: 'vide' };

  let inconnu = null;
  for (const adresse of extraireAdresses(texte.normalize('NFKC'))) {
    const r = reconnaitreUrl(adresse);
    if (r && r.type !== 'inconnu') return r;
    inconnu ??= r;
  }
  if (inconnu) return inconnu;

  const numero = texte.match(/^(?:(?:shop|user|item)?\s*id|shop|n°)?\s*[:=]?\s*(\d{6,20})$/i)?.[1];
  if (numero) return { type: 'nombre', id: numero };
  if (/[￥¥€£₳¢₤$]\s?[A-Za-z0-9]{10,13}\s?[￥¥€£₳¢₤$:]/.test(texte)) return { type: 'code-taobao' };
  return { type: 'nom', texte: texte.replace(/\s+/g, ' ').slice(0, 100) };
}
