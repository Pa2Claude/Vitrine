/** Comprendre ce qui a été collé (liens courts, numéros, Yupoo…) et chercher une boutique par son nom. */
import { analyser, extraireAdresses, reconnaitreUrl } from '../../site/js/liens.js';
import * as weidian from './weidian.js';
import * as taobao from './taobao.js';
import * as annuaire from './annuaire.js';
import { lire as lireArticle } from './articles.js';
import { coeur, comparerA, identique, sansLogo, sansMessage } from './noms.js';
import { enSimplifie } from './ecritures.js';
import * as perso from './perso.js';
import { demander, ErreurSource } from './reseau.js';

const UTILE = new Set(['article', 'boutique', 'boutique-1688']);
const utile = r => (r && UTILE.has(r.type) ? r : null);

/** Cherche des adresses de produits dans le code d'une page. */
function adressesDansPage(html) {
  const texte = html.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
  const trouvees = new Map();
  for (const adresse of extraireAdresses(texte)) {
    const r = utile(reconnaitreUrl(adresse));
    if (r) trouvees.set(`${r.type}:${r.plateforme}:${r.id ?? r.url}`, r);
  }
  return [...trouvees.values()];
}

/** Les vieux liens partagés commencent encore par « http: ». */
const enHttps = url => url.replace(/^http:/, 'https:');

async function suivreLien(url) {
  let trouve = null;
  const page = await demander(enHttps(url), {
    source: 'Ce lien',
    delai: 15_000,
    surRebond: adresse => { trouve = utile(reconnaitreUrl(adresse)); return !!trouve; },
  });
  trouve ??= utile(reconnaitreUrl(page.url)) ?? adressesDansPage(page.texte)[0] ?? null;
  if (trouve) return trouve;
  throw new ErreurSource(
    "Je n'ai pas réussi à suivre ce lien. Ouvre-le dans ton navigateur, puis copie l'adresse complète de la page.",
    { genre: 'introuvable', statut: 404 },
  );
}

async function lireYupoo(url) {
  const page = await demander(enHttps(url), { source: 'Yupoo', delai: 15_000 });
  const titre = page.texte.match(/<title>([^<]*)/)?.[1].split('|')[0].trim() || 'Album Yupoo';
  return { type: 'yupoo', url, titre, trouves: adressesDansPage(page.texte).slice(0, 12) };
}

/** Un numéro seul peut être une boutique ou un article : on essaie tout ce qui est possible. */
async function deviner(id) {
  const essais = [
    weidian.infosBoutique(id).then(b => ({ type: 'boutique', plateforme: 'weidian', id, nom: b.nom, image: b.logo })),
    lireArticle('weidian', id).then(a => ({ type: 'article', plateforme: 'weidian', id, nom: a.titre.en || a.titre.zh, image: a.images[0], prix: a.prix })),
    lireArticle('taobao', id).then(a => ({ type: 'article', plateforme: 'taobao', id, nom: a.titre.en || a.titre.zh, image: a.images[0], prix: a.prix })),
    id.length <= 10 && taobao.infosBoutique(id).then(b => ({ type: 'boutique', plateforme: 'taobao', id, nom: b.nom, image: b.logo })),
  ].filter(Boolean);
  const resultats = await Promise.allSettled(essais);
  const choix = resultats.map(r => r.value).filter(Boolean);
  if (!choix.length) {
    // Une panne n'est pas une absence : on ne dit pas « introuvable » si un site n'a pas répondu.
    const panne = resultats.find(r => r.reason && r.reason.genre !== 'introuvable');
    if (panne) throw panne.reason;
    throw new ErreurSource(`Aucune boutique ni aucun article ne porte le numéro ${id}.`, { genre: 'introuvable', statut: 404 });
  }
  return choix.length === 1 ? choix[0] : { type: 'choix', choix };
}

/** Transforme ce qui a été collé en destination. */
export async function resoudre(saisie) {
  const r = analyser(saisie);
  switch (r.type) {
    case 'court': return suivreLien(r.url);
    case 'yupoo': return lireYupoo(r.url);
    case 'nombre': return deviner(r.id);
    case 'boutique-nommee': {
      const id = await taobao.numeroBoutique(r.url);
      if (id) return { type: 'boutique', plateforme: 'taobao', id };
      throw new ErreurSource(
        "Je n'arrive pas à retrouver le numéro de cette boutique. Colle plutôt le lien d'un de ses articles : j'ouvrirai toute la boutique à partir de là.",
        { genre: 'introuvable', statut: 404 },
      );
    }
    default: return r;
  }
}

// ---------------------------------------------------------------- Par nom

const CHAMPS = b => ({ plateforme: b.plateforme, id: b.id, nom: b.nom, logo: b.logo ?? null });

/** Les vendeurs que ton site connaît déjà, y compris par le surnom que tu leur as donné. */
async function dejaConnus(texte, options) {
  const [carnet, { boutiques }] = await Promise.all([annuaire.toutes(), perso.tout()]);
  const ressemblance = comparerA(texte);
  return carnet
    .map(b => {
      const appels = [b.nom, ...(b.alias ?? []), boutiques[`${b.plateforme}:${b.id}`]?.surnom].filter(Boolean);
      return {
        ...CHAMPS(b), connue: true,
        exact: appels.some(n => identique(n, texte, options)),
        proche: Math.max(...appels.map(ressemblance)),
      };
    })
    .filter(b => b.exact || b.proche)
    .sort((a, b) => b.exact - a.exact || b.proche - a.proche)
    .slice(0, 8);
}

const NOMS = { weidian: 'Weidian', taobao: 'Taobao' };

/** On identifie des vendeurs pendant quelques secondes, sans surcharger les sites, et on n'attend jamais plus que le maximum. */
const DUREE = 8000;
const MAXIMUM = 12_000;
const LECTEURS = 4;
const VENDEURS_MAX = 20;
/** Plusieurs échecs de suite : le site veut sans doute qu'on ralentisse, on n'insiste pas. */
const REFUS_MAX = 3;
/** Une fois le bon nom trouvé, on regarde quand même les tout premiers vendeurs : plusieurs boutiques peuvent porter le même. */
const VERIFIER = 3;
const PATIENCE = 2500;

/** Weidian ne montre plus rien à qui ouvre trop de pages d'un coup : pour savoir qui vend quoi, on demande d'abord ailleurs. */
async function vendeurWeidian(id, boutique) {
  try {
    return (await taobao.articleWeidian(id)).boutique;
  } catch (e) {
    if (boutique) return weidian.infosBoutique(boutique);
    if (e.genre === 'introuvable') throw e;
    return weidian.boutiqueDeLArticle(id);
  }
}

/**
 * Une recherche donne des articles, jamais le nom des vendeurs : il faut lire une page pour savoir à qui est un article.
 * On commence donc par les vendeurs les plus probables, et on s'arrête quand le bon nom est trouvé.
 */
class Enquete {
  vendeurs = new Map();
  repondu = false;
  lus = 0;
  refus = 0;
  /** Pourquoi la recherche elle-même a échoué, et combien de vendeurs n'ont pas pu être identifiés. */
  erreur = null;
  rates = 0;

  /** `juger(nom)` compare un nom à celui cherché ; `trouve()` dit si le bon nom est déjà sorti, ici ou sur l'autre site. */
  constructor(plateforme, { juger, trouve, emettre, continuer }) {
    Object.assign(this, { plateforme, juger, trouve, emettre, continuer });
  }

  /** `montres` : articles affichés à l'écran ; on donne alors leur vendeur même si son nom n'a rien à voir. */
  ajouter(articles, montres = []) {
    if (montres.length) this.emettre({ e: 'articles', liste: montres });
    const ici = new Map();
    for (const a of articles) {
      const cle = a.boutique ? 'boutique:' + a.boutique : a.vendeur ?? 'article:' + a.id;
      if (!ici.has(cle)) ici.set(cle, []);
      ici.get(cle).push(a);
    }
    let rang = 0;
    for (const [cle, siens] of ici) {
      const v = this.vendeurs.get(cle) ?? { articles: [], points: 0, montre: false, lu: false };
      const connus = new Set(v.articles.map(a => a.id));
      v.articles.push(...siens.filter(a => !connus.has(a.id)));
      v.montre ||= siens.some(a => montres.includes(a));
      // Plusieurs articles du même vendeur : c'est presque toujours son nom qui a fait sortir ces articles.
      v.points += 2 * Math.min(siens.length - 1, 4) + 1 / ++rang;
      this.vendeurs.set(cle, v);
    }
  }

  async boutiqueDe({ articles: [{ id, vendeur, boutique }] }) {
    const { plateforme } = this;
    const connue = boutique ? await annuaire.trouver(plateforme, boutique) : await annuaire.parVendeur(plateforme, vendeur);
    if (connue) return connue;
    const b = plateforme === 'taobao' ? (await taobao.article(id)).boutique : await vendeurWeidian(id, boutique);
    if (!b?.id || !b.nom) return null;
    await annuaire.noter({ ...b, vendeur });
    return b;
  }

  async identifier(v) {
    try {
      const b = await this.boutiqueDe(v);
      this.refus = 0;
      if (!b) return;
      const avis = this.juger(b.nom);
      if (avis.exact || avis.proche || v.montre) {
        this.emettre({ e: 'boutiques', liste: [{ ...CHAMPS(b), ...avis, vignettes: v.articles.map(a => a.image).filter(Boolean).slice(0, 4), articles: v.articles.map(a => a.id) }] });
      }
    } catch (e) {
      if (e.genre === 'introuvable') return;
      this.refus++;
      this.rates++;
    }
  }

  /**
   * Attend des recherches d'articles et identifie leurs vendeurs dès que la première répond, les plus probables d'abord.
   * `choisir` : parmi les articles de la première recherche, la principale, ceux à montrer à l'écran.
   */
  async mener([principale, ...autres], choisir) {
    const enCours = new Set();
    const attendre = (recherche, garder, siErreur) => {
      const p = recherche.then(articles => this.ajouter(articles, garder?.(articles)), siErreur).finally(() => enCours.delete(p));
      enCours.add(p);
      return p;
    };
    const premiere = attendre(principale, choisir, e => { if (choisir) this.erreur = e; }).finally(() => { this.repondu = true; });
    for (const r of autres) attendre(r, null, () => {});

    const lire = async () => {
      while (this.lus < (this.trouve() ? VERIFIER : VENDEURS_MAX) && this.refus < REFUS_MAX && this.continuer()) {
        const [v] = [...this.vendeurs.values()].filter(x => !x.lu).sort((a, b) => b.points - a.points);
        if (v) {
          this.lus++;
          v.lu = true;
          await this.identifier(v);
        } else if (enCours.size) await Promise.race(enCours);
        else return;
      }
    };
    await Promise.all([premiere, ...Array.from({ length: LECTEURS }, lire)]);
  }
}

/** Mots de la recherche qui doivent apparaître dans un titre pour qu'il ait un rapport. */
function motsCles(texte) {
  return texte.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(m => m.length >= (/[\u4e00-\u9fff]/.test(m) ? 2 : 3));
}

/**
 * Cherche une boutique par son nom et envoie les résultats au fur et à mesure.
 * Messages : { e: 'boutiques', liste }, { e: 'articles', liste }, { e: 'alerte', message }, { e: 'fin' }.
 * Chaque boutique est `exact` (c'est ce nom) ou plus ou moins `proche` (de 0 à 1).
 *
 * `titres` : articles vus sur une capture, qui aident à retrouver le vendeur. `coupe` : on n'a que le début du nom.
 * `ouverte` : devient faux quand la page est fermée.
 */
export async function chercherParNom(texte, envoyer, { titres = [], coupe = false, ouverte = () => true, patience = PATIENCE, maximum = MAXIMUM } = {}) {
  const limite = Date.now() + DUREE;
  let fini = false;
  const ressemblance = comparerA(texte);
  const connus = await dejaConnus(texte, { coupe });
  let exacte = connus.some(b => b.exact);
  let prevenir;
  const nomSorti = new Promise(ok => { prevenir = ok; });
  const outils = {
    juger: nom => {
      const exact = identique(nom, texte, { coupe });
      if (exact) {
        exacte = true;
        prevenir();
      }
      return { exact, proche: ressemblance(nom) };
    },
    trouve: () => exacte,
    emettre: message => { if (!fini) envoyer(message); },
    continuer: () => !fini && ouverte() && Date.now() < limite,
  };
  if (connus.length) envoyer({ e: 'boutiques', liste: connus });

  const nom = sansMessage(texte);
  const chezW = new Enquete('weidian', outils);
  const chezT = new Enquete('taobao', outils);

  const fouillerWeidian = async () => {
    await chezW.mener([weidian.chercher(nom)], articles => articles);
    if (exacte || !outils.continuer()) return;
    // Rien d'exact : on cherche plus loin, avec ce que ce nom a de particulier. C'est là que sortent les noms proches.
    const autres = new Set([coeur(nom), sansLogo(nom), enSimplifie(nom), ...titres.slice(0, 2)]);
    autres.delete(nom);
    await chezW.mener([weidian.chercher(nom, 2), ...[...autres].map(t => weidian.chercher(t))]);
  };

  // Sans compte, Taobao ne cherche que des articles. Entre guillemets ou avec un vêtement, le nom fait mieux ressortir ceux du vendeur.
  const fouillerTaobao = () => {
    const mots = motsCles(nom);
    const demandes = [...new Set([nom, `"${nom}"`, sansLogo(nom), ...titres.slice(0, 3), `${nom} T恤`, `${nom} 夹克`])];
    // Cette recherche renvoie toujours quelque chose, même sans rapport : on ne montre que les titres qui collent.
    return chezT.mener(demandes.map(t => taobao.chercher(t)), articles => articles.filter(a => mots.length > 0 && mots.every(m => `${a.titre.zh} ${a.titre.en}`.toLowerCase().includes(m))));
  };

  const dans = ms => new Promise(ok => { setTimeout(ok, ms).unref(); });
  await Promise.race([
    Promise.all([fouillerWeidian(), fouillerTaobao()]),
    // Le bon nom est sorti : on laisse encore un instant aux autres réponses, sans attendre celles qui traînent.
    nomSorti.then(() => dans(patience)),
    dans(maximum),
  ]);
  for (const { plateforme, repondu, erreur, rates, lus, vendeurs } of [chezW, chezT]) {
    if (erreur && !vendeurs.size) envoyer({ e: 'alerte', message: erreur.message });
    else if (exacte) continue;
    else if (!repondu) envoyer({ e: 'alerte', message: `${NOMS[plateforme]} met trop de temps à répondre.` });
    // Un vendeur sur vingt qui ne se laisse pas lire, c'est normal. Un sur trois, il en manque vraiment.
    else if (rates * 3 >= lus && rates > 1) envoyer({ e: 'alerte', message: `Le nom de certains vendeurs ${NOMS[plateforme]} ne peut pas être lu en ce moment. Ça ne vient pas de toi.` });
  }
  fini = true;
  envoyer({ e: 'fin' });
}
