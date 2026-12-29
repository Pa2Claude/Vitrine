/**
 * Garde chaque boutique ouverte : ses articles, ce qui est nouveau, et les prix qui ont bougé.
 * À la réouverture, la dernière version s'affiche tout de suite pendant que la nouvelle se charge.
 */
import * as weidian from './weidian.js';
import * as taobao from './taobao.js';
import * as annuaire from './annuaire.js';
import { introuvable } from './reseau.js';
import { ecrire, effacer, lire, lister } from './stockage.js';
import { dictionnaire } from './traduction.js';

const SOURCES = { weidian, taobao };

const FRAICHEUR = 20 * 60_000;
const JOUR = 24 * 3600_000;
const NOUVEAUTE = 14 * JOUR;
/** La liste Taobao oublie parfois un article d'une fois sur l'autre : on le garde une semaine avant de le retirer. */
const PATIENCE = { weidian: 0, taobao: 7 * JOUR };
/** Les prix Taobao varient de quelques % selon la source : en dessous, ce n'est pas un vrai changement. */
const ECART_PRIX = { weidian: 0.005, taobao: 0.05 };
const VISITE_DISTINCTE = 60 * 60_000;
const EN_MEMOIRE = 40;

/** Un prix a-t-il vraiment changé ? */
export const aBouge = (plateforme, avant, apres) => !!avant && !!apres && Math.abs(apres - avant) / avant > ECART_PRIX[plateforme];

const ouvertes = new Map(); // clé → Promise<Boutique>

class Boutique {
  infos = null;
  rayons = []; // ceux que le vendeur a créés, sur Weidian
  lusParRayon = new Map(); // rayon → { lu, articles }
  articles = new Map(); // empreinte → article
  suivi = {}; // empreinte → { p: vu la 1re fois, d: vu la dernière fois, x: prix, a: prix d'avant, c: date du changement }
  visites = { precedente: 0, derniere: 0 };
  lu = 0;
  tronque = false;
  secours = false; // vrai si la dernière lecture vient de la source de secours
  enCours = null;
  auditeurs = new Set();

  constructor(plateforme, id) {
    this.plateforme = plateforme;
    this.id = id;
    this.source = SOURCES[plateforme];
    this.fichier = `boutiques/${plateforme}-${id}.json`;
  }

  async charger() {
    this.enFrancais = await dictionnaire();
    const g = await lire(this.fichier);
    if (!g) return this;
    this.infos = g.infos ?? null;
    this.rayons = g.rayons ?? [];
    this.articles = new Map((g.articles ?? []).map(a => [a.empreinte, a]));
    this.suivi = g.suivi ?? {};
    this.visites = g.visites ?? this.visites;
    this.lu = g.lu ?? 0;
    this.tronque = !!g.tronque;
    this.secours = !!g.secours;
    return this;
  }

  enregistrer() {
    ecrire(this.fichier, () => ({
      infos: this.infos, rayons: this.rayons, lu: this.lu, tronque: this.tronque, secours: this.secours, visites: this.visites, articles: [...this.articles.values()], suivi: this.suivi,
    }));
  }

  diffuser(message) { for (const f of this.auditeurs) f(message); }

  /** Met à jour ce qu'on sait d'un article (première apparition, changement de prix). */
  noter(a, maintenant, premiereLecture) {
    const avant = this.articles.get(a.empreinte);
    if (avant) {
      // Un vrai numéro ou un titre anglais déjà trouvé ne doit pas se perdre si la source l'oublie cette fois-ci.
      if (/^\d+$/.test(avant.id) && !/^\d+$/.test(a.id)) a.id = avant.id;
      a.titre.en ||= avant.titre.en;
    }
    const s = this.suivi[a.empreinte];
    if (!s) {
      this.suivi[a.empreinte] = { p: premiereLecture ? 0 : maintenant, d: maintenant, x: a.prix };
      return;
    }
    s.d = maintenant;
    if (aBouge(this.plateforme, s.x, a.prix)) {
      Object.assign(s, { a: s.x, c: maintenant, x: a.prix });
    } else if (a.prix && !s.x) {
      s.x = a.prix;
    }
  }

  /** Version envoyée au site. Un article est « nouveau » s'il est apparu depuis la visite de référence. */
  habiller(a, reference = this.visites.precedente) {
    const s = this.suivi[a.empreinte] ?? {};
    const maintenant = Date.now();
    const depuisVisite = s.p > 0 && s.p > reference;
    const recent = a.ajoute && maintenant - a.ajoute < NOUVEAUTE;
    return {
      ...a,
      titre: { ...a.titre, fr: this.enFrancais(a.titre.zh || a.titre.en) },
      plateforme: this.plateforme,
      nouveau: depuisVisite || !!recent,
      prixAvant: s.a && s.c > maintenant - NOUVEAUTE ? s.a : null,
    };
  }

  liste() { return [...this.articles.values()].map(a => this.habiller(a)); }
  fin() { return { e: 'fin', cles: [...this.articles.keys()], tronque: this.tronque, lu: this.lu }; }

  rafraichir() {
    this.enCours ??= this.#relire().finally(() => { this.enCours = null; });
    return this.enCours;
  }

  async #relireInfos() {
    try {
      this.infos = await this.source.infosBoutique(this.id);
      annuaire.noter(this.infos);
    } catch (e) {
      // Sans fiche, on garde l'ancienne, ou au moins le nom si on l'a déjà croisé.
      this.infos ??= await annuaire.trouver(this.plateforme, this.id);
      if (!this.infos) throw e;
    }
    this.diffuser({ e: 'infos', infos: this.infos });
  }

  async #relireRayons() {
    if (!this.source.rayons) return;
    try {
      this.rayons = await this.source.rayons(this.id);
      this.diffuser({ e: 'rayons', rayons: this.rayons });
    } catch { /* on garde ceux de la dernière fois */ }
  }

  /** Les articles d'un rayon du vendeur, y compris ceux trop anciens pour être dans la liste de la boutique. */
  async lireRayon(rayon, emettre) {
    const garde = this.lusParRayon.get(rayon);
    if (garde && Date.now() - garde.lu < FRAICHEUR) return emettre(garde.articles);
    const articles = [];
    for await (const lot of this.source.articlesDuRayon(this.id, rayon)) {
      articles.push(...lot);
      emettre(lot);
    }
    this.lusParRayon.set(rayon, { lu: Date.now(), articles });
  }

  async #relire() {
    const premiereLecture = !this.lu || this.secours;
    const maintenant = Date.now();
    const vus = new Map();
    const infos = this.#relireInfos().then(() => null, e => e);
    const rayons = this.#relireRayons();

    const lots = this.source.articlesBoutique(this.id, { secours: premiereLecture });
    let lot = await lots.next();
    while (!lot.done) {
      for (const a of lot.value) {
        this.noter(a, maintenant, premiereLecture);
        vus.set(a.empreinte, a);
        this.articles.set(a.empreinte, a);
      }
      this.diffuser({ e: 'articles', liste: lot.value.map(a => this.habiller(a)) });
      lot = await lots.next();
    }
    await rayons;
    const erreurInfos = await infos;
    if (erreurInfos && !vus.size) throw erreurInfos;
    this.infos ??= { plateforme: this.plateforme, id: this.id, nom: `Boutique ${this.id}`, logo: null };

    // On reprend l'ordre du vendeur (nouveautés en premier), puis les articles oubliés cette fois-ci par la source.
    // Si la source a changé, les anciens articles sont les mêmes sous une autre forme : on ne les garde pas.
    const { tronque = false, secours = false } = lot.value ?? {};
    const limite = secours === this.secours ? maintenant - PATIENCE[this.plateforme] : Infinity;
    const oublies = [...this.articles].filter(([cle]) => !vus.has(cle) && (this.suivi[cle]?.d ?? 0) > limite);
    this.articles = new Map([...vus, ...oublies]);
    Object.assign(this, { tronque, secours, lu: maintenant });
    this.enregistrer();
  }

  noterVisite() {
    const maintenant = Date.now();
    if (maintenant - this.visites.derniere > VISITE_DISTINCTE) {
      this.visites = { precedente: this.visites.derniere, derniere: maintenant };
    } else {
      this.visites.derniere = maintenant;
    }
    this.enregistrer();
  }

  get perimee() { return Date.now() - this.lu > FRAICHEUR; }
}

/** Vrai si `b` désigne une boutique que le site sait lire. Ces deux champs servent à nommer un fichier : rien d'autre n'est accepté. */
export const lisible = b => Object.hasOwn(SOURCES, b?.plateforme ?? '') && typeof b.id === 'string' && /^\d{5,20}$/.test(b.id);

export async function ouvrir(plateforme, id) {
  if (!lisible({ plateforme, id })) throw introuvable("Cette boutique n'existe pas.");
  const cle = `${plateforme}:${id}`;
  const promesse = ouvertes.get(cle) ?? new Boutique(plateforme, id).charger();
  ouvertes.delete(cle); // remise en fin de liste : les plus anciennes sont oubliées d'abord
  ouvertes.set(cle, promesse);
  if (ouvertes.size > EN_MEMOIRE) {
    for (const [autre, p] of ouvertes) {
      if (autre === cle) break;
      const b = await p;
      if (!b.enCours && !b.auditeurs.size) { ouvertes.delete(autre); break; }
    }
  }
  return promesse;
}

/**
 * Envoie la boutique au fur et à mesure : `infos`, puis des paquets d'`articles`, puis `fin`.
 * `emettre` renvoie `false` quand la page a été fermée.
 */
export async function suivre(plateforme, id, emettre, { frais = false } = {}) {
  const b = await ouvrir(plateforme, id);
  b.noterVisite(); // avant d'envoyer quoi que ce soit : « nouveau » se mesure par rapport à la visite précédente
  // Une boutique jamais ouverte a peut-être déjà été croisée dans une recherche : son nom s'affiche alors tout de suite.
  const infos = b.infos ?? await annuaire.trouver(plateforme, id);
  if (infos) emettre({ e: 'infos', infos });
  if (b.rayons.length) emettre({ e: 'rayons', rayons: b.rayons });
  if (b.articles.size) emettre({ e: 'articles', liste: b.liste() });
  if (b.lu && !b.perimee && !frais && !b.enCours) return emettre(b.fin());

  b.auditeurs.add(emettre);
  try {
    await b.rafraichir();
    emettre(b.fin());
  } catch (e) {
    // Mieux vaut montrer la dernière version connue qu'une page vide.
    if (!b.lu) throw e;
    emettre({ ...b.fin(), alerte: e.message });
  } finally {
    b.auditeurs.delete(emettre);
  }
}

/** Envoie les articles d'un ou plusieurs rayons du vendeur. Seuls les numéros de ses propres rayons sont acceptés. */
export async function lireRayons(plateforme, id, voulus, emettre) {
  const b = await ouvrir(plateforme, id);
  const existe = (n, liste = b.rayons) => liste.some(r => r.id === n || existe(n, r.dedans ?? []));
  const aLire = voulus.filter(n => existe(n));
  if (!aLire.length) throw introuvable("Ce rayon n'existe plus chez ce vendeur.");
  const lire = async () => {
    for (let n = aLire.shift(); n; n = aLire.shift()) {
      await b.lireRayon(n, lot => emettre({ e: 'rayon', rayon: n, liste: lot.map(a => b.habiller(b.articles.get(a.empreinte) ?? a)) }));
      emettre({ e: 'rayon-fini', rayon: n });
    }
  };
  await Promise.all([lire(), lire()]);
  emettre({ e: 'fin' });
}

const SEULEMENT_VUES = 150;
/** Les boutiques que tu as seulement regardées finissent par s'en aller. `utiles` : celles de tes vendeurs, favoris et envies, qui restent. */
export async function nettoyer(utiles) {
  const restent = new Set(utiles.filter(lisible).map(b => `${b.plateforme}-${b.id}.json`));
  const vues = (await lister('boutiques')).filter(({ nom }) => /^(?:weidian|taobao)-\d+\.json$/.test(nom) && !restent.has(nom));
  for (const { nom } of vues.slice(SEULEMENT_VUES)) await effacer(`boutiques/${nom}`);
}

const A_LA_UNE = 12;

/** Résumé pour la page d'accueil, avec les derniers articles : ceux que tu n'as pas encore vus d'abord. */
export async function resume(plateforme, id, { relire = false } = {}) {
  const b = await ouvrir(plateforme, id);
  if (relire && b.perimee) await b.rafraichir().catch(() => {});
  const articles = [...b.articles.values()];
  const { derniere } = b.visites;
  const pasVus = articles.filter(a => {
    const s = b.suivi[a.empreinte];
    return s?.p > 0 && s.p > derniere;
  });
  const aLaUne = [...new Set([...pasVus, ...articles])].filter(a => a.stock !== 0).slice(0, A_LA_UNE);
  return {
    plateforme, id,
    nom: b.infos?.nom ?? (await annuaire.trouver(plateforme, id))?.nom ?? null,
    logo: b.infos?.logo ?? null,
    total: b.lu ? articles.length : null,
    nouveaux: pasVus.length,
    articles: aLaUne.map(a => b.habiller(a, derniere)),
    aJour: !b.perimee,
  };
}

const chercherDans = (b, { id, empreinte }) => b.articles.get(empreinte) ?? [...b.articles.values()].find(a => a.id === id);

/** Ce que les boutiques déjà lues savent d'un article, sans rien demander à Internet. */
export async function dejaVu(plateforme, id, { boutique, empreinte } = {}) {
  const possibles = boutique ? [ouvrir(plateforme, boutique)] : [...ouvertes].filter(([cle]) => cle.startsWith(`${plateforme}:`)).map(([, b]) => b);
  for (const b of await Promise.all(possibles)) {
    const a = chercherDans(b, { id, empreinte });
    if (a) return { ...b.habiller(a), boutique: { plateforme, id: b.id, nom: b.infos?.nom ?? `Boutique ${b.id}` } };
  }
  return null;
}

/** Où en est un article chez son vendeur, d'après la dernière lecture de sa boutique. `null` si on n'en sait rien. */
export async function situer({ plateforme, id, empreinte, boutique, t = 0 }) {
  if (!lisible(boutique) || boutique.plateforme !== plateforme) return null;
  const b = await ouvrir(plateforme, boutique.id);
  if (!b.lu) return null;
  const a = chercherDans(b, { id, empreinte });
  if (a) return { prix: a.prix ?? null, stock: a.stock ?? null };
  // Absent, oui, mais seulement si on a lu toute la boutique après l'avoir vu, et si on saurait le reconnaître.
  return !b.tronque && !b.secours && b.lu > t && (empreinte || plateforme === 'weidian') ? { disparu: true } : null;
}

/** Relit une boutique dont la dernière lecture a plus de `age` millisecondes. Renvoie vrai si c'est fait. */
export async function relireSiVieille(plateforme, id, age) {
  const b = await ouvrir(plateforme, id);
  return Date.now() - b.lu > age && b.rafraichir().then(() => true, () => false);
}

/** Retrouve un article par son empreinte, quand son jeton Taobao n'est plus accepté. */
export async function parEmpreinte(plateforme, idBoutique, empreinte) {
  const b = await ouvrir(plateforme, idBoutique);
  if (!b.articles.has(empreinte) || b.perimee) await b.rafraichir().catch(() => {});
  return b.articles.get(empreinte) ?? null;
}
