/**
 * Lecture de Taobao (et des articles 1688).
 *
 * Taobao exige un compte pour montrer ses pages. On passe donc par ce que d'autres sites
 * affichent à tout le monde, sans compte. Ils ne servent qu'à lire : leur nom n'apparaît jamais à l'écran.
 *   - Oopbuy pour la liste des articles d'une boutique ;
 *   - CSSBuy pour le détail d'un article (tailles, prix, stock), Weidian compris quand Weidian refuse sa page ;
 *   - Fishgoo pour le logo et pour retrouver le numéro d'une boutique ;
 *   - USFans en secours si Oopbuy ne répond pas.
 */
import { createHash } from 'node:crypto';
import { demanderJson, ErreurSource, introuvable } from './reseau.js';
import { image, nombre } from './weidian.js';

// Le nom affiché dans les messages d'erreur : « … ne répond pas », « … met trop de temps à répondre ».
const LISTES = 'Le service qui lit Taobao';
const FICHES = 'Le service qui lit cet article';

const OOPBUY = { source: LISTES, entetes: { Origin: 'https://oopbuy.com', Referer: 'https://oopbuy.com/' } };
const CSSBUY = { source: FICHES, entetes: { Referer: 'https://www.cssbuy.com/' }, delai: 20_000 };
const FISHGOO = { source: LISTES, entetes: { Origin: 'https://www.fishgoo.com', Referer: 'https://www.fishgoo.com/' } };
const USFANS = { source: LISTES, entetes: { Origin: 'https://usfans.com', Referer: 'https://usfans.com/' } };

const PAR_PAGE = 100;
const PAGES_MAX = 15;

export const estNumero = id => /^\d{5,20}$/.test(id ?? '');

const nettoyerTitre = t => String(t ?? '').replace(/\s+/g, ' ').trim();
/** Oopbuy laisse parfois le chinois à la place du titre anglais. */
const titreAnglais = t => (/[\u4e00-\u9fff]/.test(t ?? '') ? '' : nettoyerTitre(t));
const empreinte = (titre, photo) => createHash('sha1')
  .update(titre + '|' + (photo ?? '').split('/').pop())
  .digest('base64url').slice(0, 14);

// ---------------------------------------------------------------- Boutique

export async function infosBoutique(id) {
  const [chezOopbuy, chezFishgoo] = await Promise.allSettled([
    demanderJson(`https://webapi.oopbuy.com/shop/pub/info?channel=TAOBAO&source=store&shopId=${id}`, OOPBUY),
    demanderJson('https://api.fishgoo.com/api/datacenter/shop/anno/shopInfo', { ...FISHGOO, corps: { source: 'taobao', shopId: String(id) }, essais: 1 }),
  ]);
  const o = chezOopbuy.value?.result;
  const f = chezFishgoo.value?.data;
  const nom = o?.shopName || f?.shopName;
  if (!nom) {
    if (chezOopbuy.status === 'rejected') throw chezOopbuy.reason;
    throw introuvable("Cette boutique Taobao n'existe pas, ou elle est réservée aux comptes Taobao.", LISTES);
  }
  return { plateforme: 'taobao', id: String(id), nom, logo: image(f?.shopLogo) ?? image(o?.shopImg), ville: null, abonnes: null, fidelite: null };
}

/** Retrouve le numéro d'une boutique qui a un nom dans son adresse (ex. lining.tmall.com). */
export async function numeroBoutique(url) {
  const r = await demanderJson('https://api.fishgoo.com/api/datacenter/shop/anno/url/parse', { ...FISHGOO, corps: { shopUrl: url }, essais: 1 });
  return estNumero(r?.data?.shopId) ? r.data.shopId : null;
}

/**
 * Oopbuy répète souvent le même article avec des identifiants différents : un numéro Taobao
 * (utile pour faire un vrai lien) ou un jeton. On fusionne les répétitions et on garde le meilleur.
 */
export class Fusion {
  articles = new Map();

  ajouter(ligne) {
    const zh = nettoyerTitre(ligne.titreZh);
    const photo = image(ligne.image);
    if (!ligne.id || (!zh && !ligne.titreEn)) return null;
    const cle = empreinte(zh || ligne.titreEn, photo);
    const connu = this.articles.get(cle);
    if (!connu) {
      const nouveau = {
        id: ligne.id,
        empreinte: cle,
        titre: { zh, en: titreAnglais(ligne.titreEn) },
        image: photo,
        prix: ligne.prix,
        ventes: ligne.ventes || null,
      };
      this.articles.set(cle, nouveau);
      return nouveau;
    }
    if (estNumero(ligne.id) && !estNumero(connu.id)) connu.id = ligne.id;
    connu.titre.en ||= titreAnglais(ligne.titreEn);
    // Les jetons affichent environ 3 % de plus que le vrai prix : le plus bas est le bon.
    if (ligne.prix && (!connu.prix || ligne.prix < connu.prix)) connu.prix = ligne.prix;
    return connu;
  }
}

async function pageOopbuy(id, page) {
  const lire = lang => demanderJson(
    `https://webapi.oopbuy.com/shop/pub/goods/list?pageSize=${PAR_PAGE}&page=${page}&channel=TAOBAO&shopId=${id}`,
    { ...OOPBUY, entetes: { ...OOPBUY.entetes, lang } },
  );
  const [zh, en] = await Promise.all([lire('zh_CN'), lire('en_US').catch(() => null)]);
  if (!zh?.success && !Array.isArray(zh?.result?.data)) {
    if (/not exist/i.test(zh?.message ?? '')) throw introuvable("Je n'arrive pas à trouver les articles de cette boutique Taobao.", LISTES);
    throw new ErreurSource(`${LISTES} a refusé la demande (${zh?.message ?? 'raison inconnue'}).`, { source: LISTES });
  }
  const anglais = new Map((en?.result?.data ?? []).map(x => [x.spuNo, x.subject]));
  return (zh.result.data ?? []).map(x => ({
    id: x.spuNo,
    titreZh: x.subject,
    titreEn: anglais.get(x.spuNo),
    image: x.mainImg,
    prix: nombre(x.priceCNY),
    ventes: nombre(x.salesVolume),
  }));
}

async function pageUsfans(id, page) {
  const r = await demanderJson('https://usfans.com/api/goods/search/keyword', {
    ...USFANS, corps: { channel: 2, shopId: String(id), pageNum: page, pageSize: 20 },
  });
  return (r?.data?.records ?? []).map(x => ({ id: String(x.goodsId ?? ''), titreZh: '', titreEn: x.title, image: x.image, prix: nombre(x.price) }));
}

/**
 * `secours` : autorise USFans si Oopbuy ne répond pas. Ses titres sont en anglais seulement, donc ses articles
 * ne se comparent pas à ceux d'Oopbuy : on ne s'en sert que pour une boutique jamais lue.
 */
export async function* articlesBoutique(id, { secours: permis = true } = {}) {
  const fusion = new Fusion();
  const verser = lignes => [...new Set(lignes.map(l => fusion.ajouter(l)).filter(Boolean))];

  let premiere;
  try {
    premiere = await pageOopbuy(id, 1);
  } catch (e) {
    if (e.genre === 'introuvable' || !permis) throw e;
    // USFans ne donne que 20 articles par page, et pas de vrais numéros.
    const secours = await pageUsfans(id, 1).catch(() => []);
    if (!secours.length) throw e;
    yield verser(secours);
    for (let p = 2; p <= 17; p += 4) {
      const pages = await Promise.all([0, 1, 2, 3].map(n => pageUsfans(id, p + n).catch(() => [])));
      yield verser(pages.flat());
      if (pages.some(x => !x.length)) break;
    }
    return { tronque: true, secours: true };
  }
  yield verser(premiere);

  let complete = premiere.length === PAR_PAGE;
  for (let p = 2; complete && p <= PAGES_MAX; p += 3) {
    const resultats = await Promise.allSettled([p, p + 1, p + 2].map(n => pageOopbuy(id, n)));
    const pages = resultats.map(r => r.value ?? []);
    yield verser(pages.flat());
    complete = pages.every(x => x.length === PAR_PAGE);
  }
  return { tronque: complete };
}

// ---------------------------------------------------------------- Article

/** Dans la description, on ne garde que les images et le texte : jamais le code HTML du vendeur. */
export function lireDescription(html) {
  const blocs = [];
  const vues = new Set();
  for (const m of String(html ?? '').matchAll(/<img\b[^>]*?\b(?:data-)?(?:ks-lazyload|src)\s*=\s*["']?([^"'\s>]+)|>([^<]+)</gi)) {
    if (m[1]) {
      const u = image(m[1].replace(/&amp;/g, '&'));
      if (u && !vues.has(u) && !/spaceball|blank\.gif|s\.gif$/i.test(u)) { vues.add(u); blocs.push({ image: u }); }
    } else {
      const t = m[2].replace(/&nbsp;|&#160;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
      if (t) blocs.push({ texte: t });
    }
  }
  return blocs;
}

async function detailCssbuy(source, id) {
  const r = await demanderJson(
    `https://www.cssbuy.com/api/v3/goodsSearch/detail?source=${source}&itemId=${encodeURIComponent(id)}&lang=en`, CSSBUY,
  );
  if (r?.code === 0 && r.data) return r.data;
  // Le même code veut dire « cet article n'existe plus » ou « je n'arrive pas à le lire en ce moment » : seul le message change.
  if (r?.code === 400 && !/try again|failed to/i.test(r.msg ?? '')) throw introuvable("Cet article n'existe plus, ou il ne s'affiche pas sans compte.", FICHES);
  throw new ErreurSource(`${FICHES} est en panne en ce moment. Ça ne vient pas de toi : réessaie plus tard.`, { source: FICHES });
}

/** CSSBuy a son propre jeton pour les articles dont Taobao cache le numéro. */
async function jetonCssbuy(jeton) {
  const adresse = 'https://distributor.taobao.global/apps/source/detail?mi_id=' + jeton;
  const r = await demanderJson('https://www.cssbuy.com/api/v3/goodsSearch/toLocalUrl?url=' + encodeURIComponent(adresse), CSSBUY);
  const id = r?.data?.itemId;
  if (!id || !/^[\w-]{10,300}$/.test(id)) throw introuvable("Cet article n'est plus reconnu. Le vendeur l'a peut-être retiré.", FICHES);
  return id;
}

function depuisCssbuy(d, plateforme, id, jeton) {
  const axes = (d.properties ?? []).map(p => ({
    cle: String(p.id),
    nom: p.name,
    valeurs: (p.values ?? []).map(v => ({ id: String(v.id), nom: v.name, image: image(v.imageUrl) })),
  }));
  const modeles = (d.skus ?? []).map(s => {
    const choix = new Map(String(s.properties ?? '').split(';').filter(Boolean).map(c => c.split(':')));
    return { id: String(s.skuId), valeurs: axes.map(a => choix.get(a.cle) ?? ''), prix: nombre(s.price), stock: nombre(s.quantity) };
  });
  const prix = modeles.map(m => m.prix).filter(Boolean);
  const vendeur = d.seller ?? {};
  const numero = { taobao: vendeur.openId, weidian: String(vendeur.sellerUrl ?? '').match(/[?&]userid=(\d+)/)?.[1] }[plateforme];
  const idBoutique = estNumero(numero) ? numero : null;
  return {
    plateforme,
    id: String(id),
    jeton: jeton ?? null,
    titre: { zh: nettoyerTitre(d.title), en: nettoyerTitre(d.titleEn) },
    images: [...new Set([d.coverImage, ...(d.images ?? [])].map(image).filter(Boolean))],
    prix: prix.length ? Math.min(...prix) : nombre(d.price),
    prixMax: prix.length ? Math.max(...prix) : nombre(d.price),
    prixBarre: null,
    ventes: nombre(d.sales),
    stock: modeles.length ? modeles.reduce((s, m) => s + (m.stock ?? 0), 0) : null,
    axes: axes.map(({ nom, valeurs }) => ({ nom, valeurs })),
    modeles,
    port: d.postFee ? `${d.postFee} ¥` : null,
    boutique: vendeur.shopName ? { plateforme, id: idBoutique, nom: vendeur.shopName } : null,
    description: lireDescription(d.description),
    indisponible: null,
  };
}

export async function article(id) {
  if (estNumero(id)) return depuisCssbuy(await detailCssbuy(2, id), 'taobao', id);
  const jeton = await jetonCssbuy(id);
  return depuisCssbuy(await detailCssbuy(2, jeton), 'taobao', id, jeton);
}

export const articleWeidian = async id => depuisCssbuy(await detailCssbuy(3, id), 'weidian', id);
export const article1688 = async id => depuisCssbuy(await detailCssbuy(1, id), '1688', id);

// ---------------------------------------------------------------- Recherche

/** Cherche des articles. Taobao ne permet pas de chercher une boutique par son nom sans compte. */
export async function chercher(texte, page = 1) {
  const lire = lang => demanderJson(
    `https://webapi.oopbuy.com/product/search/keyword?channel=TAOBAO&keyword=${encodeURIComponent(texte)}&pageNo=${page}&pageSize=20`,
    { ...OOPBUY, delai: 20_000, entetes: { ...OOPBUY.entetes, lang } },
  );
  const r = await lire('en_US');
  if (r?.recommendResult?.disableType === 'PROHIBITED_WORD') {
    throw new ErreurSource("La recherche Taobao refuse ce mot (souvent un nom de marque).", { source: LISTES, genre: 'refus' });
  }
  if (!Array.isArray(r?.result?.records)) throw new ErreurSource('La recherche Taobao a été refusée.', { source: LISTES });
  return r.result.records.filter(x => x.spuNo).map(x => {
    const zh = nettoyerTitre(x.subjectCn);
    return {
      plateforme: 'taobao',
      id: String(x.spuNo),
      empreinte: empreinte(zh || x.subject, image(x.mainImg)),
      titre: { zh, en: titreAnglais(x.subject) },
      image: image(x.mainImg),
      prix: nombre(x.cnyprice),
      ventes: nombre(x.monthSold),
      vendeur: String(x.mainImg ?? '').match(/\/i\d\/(\d{5,})\//)?.[1] ?? null,
    };
  });
}
