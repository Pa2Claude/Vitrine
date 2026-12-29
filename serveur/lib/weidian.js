/** Lecture de Weidian : tout est public, sans compte. */
import { demander, demanderJson, ErreurSource, introuvable } from './reseau.js';
import { ville } from './villes.js';

const SOURCE = 'Weidian';
const REFERENT = 'https://weidian.com/';
const REFERENT_MONDE = 'https://global.weidian.com/';

export const PAR_PAGE = 100;
/** Weidian refuse d'aller plus loin que 2 000 dans une liste. */
const DEBUT_MAX = 2000;

export const nombre = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** Les images arrivent parfois sans « https: », ou avec une taille imposée. */
export function image(u) {
  if (typeof u !== 'string' || !u) return null;
  const adresse = (u.startsWith('//') ? 'https:' + u : u).replace(/^http:/, 'https:').replace(/\?w=\d+&h=\d+.*$/, '');
  return /^https:\/\/[\w.-]+\//.test(adresse) ? adresse : null;
}

async function thor(route, parametres, referent = REFERENT) {
  const url = `https://thor.weidian.com/${route}?param=${encodeURIComponent(JSON.stringify(parametres))}`;
  const j = await demanderJson(url, { source: SOURCE, entetes: { Referer: referent } });
  const code = j?.status?.code;
  if (code !== 0) {
    throw new ErreurSource(`Weidian a refusé la demande (${j?.status?.message ?? 'raison inconnue'}).`, { source: SOURCE, statut: code });
  }
  return j.result;
}

/** Les pages Weidian transportent leurs données dans un attribut `data-obj`. */
export function lireDonneesPage(html) {
  const m = html.match(/data-obj="([^"]*)"/);
  if (!m) return null;
  const json = m[1]
    .replace(/&quot;|&#34;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  try { return JSON.parse(json); } catch { return null; }
}

export async function infosBoutique(id) {
  const { texte } = await demander(`https://weidian.com/?userid=${id}`, { source: SOURCE });
  const d = lireDonneesPage(texte)?.data;
  const h = d?.shopHeader;
  if (!h?.name) throw introuvable("Cette boutique Weidian n'existe pas, ou elle est fermée.", SOURCE);
  // `sellerName` contient un numéro de téléphone masqué : on ne le reprend jamais.
  return {
    plateforme: 'weidian',
    id: String(id),
    nom: h.name,
    logo: /default/.test(h.logo ?? '') ? null : image(h.logo),
    ville: ville(d.shopLocation?.city, d.shopLocation?.province),
    abonnes: nombre(h.collect),
    fidelite: nombre(h.repurchaseRate),
  };
}

function normaliser(x) {
  const id = String(x.itemId);
  return {
    id,
    empreinte: id,
    titre: { zh: String(x.itemName ?? '').trim() },
    image: image(x.itemImg),
    prix: nombre(x.price),
    prixBarre: nombre(x.originalPrice),
    ventes: nombre(x.sold),
    stock: nombre(x.stock),
    ajoute: x.addTime || null,
  };
}

/** Lit une longue liste d'articles par paquets. `demande(debut)` en donne un. */
async function* parPaquets(demande) {
  const page = async debut => ((await demande(debut))?.itemList ?? []).filter(x => x?.itemId).map(normaliser);
  let debut = 0;
  const premiere = await page(0);
  yield premiere;
  let complete = premiere.length === PAR_PAGE;
  while (complete && debut < DEBUT_MAX) {
    const debuts = [1, 2, 3].map(n => debut + n * PAR_PAGE).filter(d => d <= DEBUT_MAX);
    const pages = await Promise.all(debuts.map(page));
    debut = debuts.at(-1);
    yield pages.flat();
    complete = pages.every(p => p.length === PAR_PAGE);
  }
  return { tronque: complete };
}

/** Rend les articles d'une boutique par paquets, du plus récent au plus ancien. */
export const articlesBoutique = id => parPaquets(debut => thor('decorate/shopDetail.tab.getItemList/1.0', {
  shopId: String(id), tabId: 3, sortOrder: 'desc', offset: debut, limit: PAR_PAGE, from: 'h5', showItemTag: true,
}));

/** Les rayons que le vendeur a créés : par type, par marque… Beaucoup de vendeurs n'en ont pas. */
export async function rayons(id) {
  const r = await thor('decorate/itemCate.getCateTree/1.0', { shopId: String(id), attrQuery: [], from: 'h5' });
  const lire = liste => (liste ?? []).filter(c => c?.cateId && c.cateName?.trim()).map(c => {
    const dedans = lire(c.childCateList);
    return { id: String(c.cateId), nom: c.cateName.trim().slice(0, 60), n: nombre(c.speCateItemNum) ?? 0, ...(dedans.length && { dedans }) };
  });
  return lire(r?.cateList).slice(0, 200);
}

export const articlesDuRayon = (id, rayon) => parPaquets(debut => thor('decorate/itemCate.getCateItemList/1.0', {
  shopId: String(id), cateId: Number(rayon), offset: debut, limit: PAR_PAGE, sortField: 'all', sortType: 'desc',
  isQdFx: false, isHideSold: false, hideSold: false, attrQuery: [], from: 'h5',
}));

export async function article(id) {
  const [page, details] = await Promise.all([
    demander(`https://weidian.com/item.html?itemID=${id}`, { source: SOURCE, essais: 1 }),
    // Donne le titre chinois d'origine ; s'il manque, on s'en passe.
    thor('detail/getItemSkuInfo/1.0', { itemId: String(id), needTranslate: false }).catch(() => null),
  ]);
  const d = lireDonneesPage(page.texte);
  const m = d?.result?.default_model;
  const info = m?.item_info;
  if (!info) throw introuvable("Cet article Weidian n'existe pas ou n'est plus visible.", SOURCE);

  const axes = (m.sku_properties?.attr_list ?? []).map(a => ({
    nom: a.attr_title,
    valeurs: a.attr_values.map(v => ({ id: String(v.attr_id), nom: v.attr_value, image: image(v.img) })),
  }));
  let modeles = Object.values(m.sku_properties?.sku ?? {}).map(s => ({
    id: String(s.id),
    valeurs: String(s.attr_ids ?? '').split('-').filter(Boolean),
    nom: s.title ?? '',
    prix: nombre(s.price),
    stock: nombre(s.stock),
    image: image(s.img),
  }));
  if (!axes.length && modeles.length > 1) {
    // Certains vendeurs n'ont pas d'options, juste une liste de modèles.
    axes.push({ nom: 'Modèle', valeurs: modeles.map(s => ({ id: s.id, nom: s.nom, image: s.image })) });
    modeles = modeles.map(s => ({ ...s, valeurs: [s.id] }));
  }
  const prix = modeles.map(s => s.prix).filter(p => p !== null);
  const prixPage = info.itemLowPrice ? info.itemLowPrice / 100 : null;
  const photos = [...new Set([...(info.imgs ?? []), info.item_head].map(image).filter(Boolean))];

  return {
    plateforme: 'weidian',
    id: String(id),
    titre: { zh: details?.itemTitle ?? '', en: info.item_name ?? '' },
    images: photos,
    prix: prix.length ? Math.min(...prix) : prixPage,
    prixMax: prix.length ? Math.max(...prix) : prixPage,
    prixBarre: nombre(info.origin_price),
    ventes: nombre(info.soldText),
    stock: nombre(info.stock),
    axes,
    modeles,
    port: m.delivery_info?.expressFeeDesc ?? null,
    boutique: info.shop_id ? { plateforme: 'weidian', id: String(info.shop_id), nom: m.shop_info?.shopName ?? '' } : null,
    indisponible: info.flag?.is_status_deleted ? 'supprime' : info.flag?.is_status_off_shelve ? 'retire' : null,
  };
}

export async function description(id) {
  const r = await thor('detail/getDetailDesc/1.0', { vItemId: String(id), needTranslate: true });
  const blocs = [];
  for (const b of r?.item_detail?.desc_content ?? []) {
    if (b.url && image(b.url) && /\.(?:jpe?g|png|webp|gif)/i.test(b.url)) blocs.push({ image: image(b.url) });
    else if (typeof b.text === 'string' && b.text.trim()) blocs.push({ texte: b.text.trim() });
  }
  return blocs;
}

/** Recherche officielle de Weidian : elle fouille les titres ET les noms de boutique. */
export async function chercher(texte, page = 1) {
  const r = await thor('overseas-service/home.searchByText/1.0', { keyword: texte, page, pageSize: 20 }, REFERENT_MONDE);
  return (r?.items ?? []).map(x => ({
    plateforme: 'weidian',
    id: String(x.itemId),
    empreinte: String(x.itemId),
    titre: { zh: String(x.title ?? '').trim() },
    image: image(x.mainPicUrl),
    prix: nombre(x.priceYuan),
    ventes: nombre(x.soldNum),
    // L'adresse des photos porte le numéro du compte vendeur, ou celui de la boutique : sert à regrouper ses articles.
    vendeur: String(x.mainPicUrl ?? '').match(/\/(?:pcitem|wdsellerw?|weidian|vshop|open)(\d{6,})-/)?.[1] ?? null,
    boutique: String(x.mainPicUrl ?? '').match(/\/resource(\d{6,})-/)?.[1] ?? null,
  }));
}

export async function boutiqueDeLArticle(id) {
  const { texte } = await demander(`https://weidian.com/item.html?itemID=${id}`, { source: SOURCE, essais: 1 });
  const m = lireDonneesPage(texte)?.result?.default_model;
  if (!m?.item_info?.shop_id) return null;
  const logo = m.shop_info?.shop_logo ?? '';
  return {
    plateforme: 'weidian',
    id: String(m.item_info.shop_id),
    nom: m.shop_info?.shopName ?? '',
    logo: /default/.test(logo) ? null : image(logo),
    abonnes: nombre(m.shop_info?.shop_collect_count),
  };
}
