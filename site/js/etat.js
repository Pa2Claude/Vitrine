/** Ce que tout le site partage : tes données, le taux de change et l'état de Kakobuy. */
import { envoyer, lire } from './api.js';
import { annoncer, ecrireNombre } from './dom.js';

export const etat = { taux: null, kakobuy: { bloque: true }, local: true, raccourci: false, miseAJour: null, perso: { boutiques: {}, favoris: {}, liste: {}, vus: {}, reglages: {} } };

const REGLAGES = { marge: 0 };
export const reglage = nom => etat.perso.reglages[nom] ?? REGLAGES[nom];

const ecouteurs = new Set();
/** `f(rubrique)` est appelé à chaque changement de tes données, jusqu'à ce que la page soit quittée. */
export function observer(f, signal) {
  ecouteurs.add(f);
  signal?.addEventListener('abort', () => ecouteurs.delete(f));
}
const prevenir = rubrique => { for (const f of [...ecouteurs]) f(rubrique); };

export async function charger() {
  Object.assign(etat, await lire('/api/depart'));
  prevenir('tout');
}

/** Change une donnée tout de suite à l'écran, puis l'enregistre. `valeur: null` la retire. */
export async function modifier(rubrique, cle, valeur) {
  const avant = etat.perso[rubrique];
  const { [cle]: _, ...reste } = avant;
  etat.perso[rubrique] = valeur === null ? reste : { ...reste, [cle]: valeur };
  prevenir(rubrique);
  try {
    if (!(await envoyer('/api/perso', { rubrique, cle, valeur })).ok) throw new Error("Ça n'a pas pu être enregistré.");
  } catch (e) {
    etat.perso[rubrique] = avant;
    prevenir(rubrique);
    annoncer(e.message);
  }
}

async function changerTout(demande) {
  const { avant, perso } = await envoyer('/api/sauvegardes', demande);
  etat.perso = perso;
  prevenir('tout');
  return avant; // la copie qui vient d'être faite, pour pouvoir annuler
}
/** Remet tes données comme dans une copie. */
export const revenir = nom => changerTout({ nom });
/** Ajoute à ce PC les données rapportées d'un autre. */
export const reprendre = donnees => changerTout({ reprendre: donnees });

export async function vider(rubrique) {
  await envoyer('/api/perso', { vider: rubrique });
  etat.perso[rubrique] = {};
  prevenir(rubrique);
}

/** Éléments d'une rubrique, du plus récent au plus ancien. */
export const recents = rubrique => Object.entries(etat.perso[rubrique]).map(([cle, v]) => ({ ...v, cle })).sort((a, b) => b.t - a.t);

/** Tes vendeurs : les favoris d'abord, puis les autres dans l'ordre où tu les as enregistrés. */
export const vendeurs = () => recents('boutiques').reverse().sort((a, b) => !!b.favori - !!a.favori);

// ---------------------------------------------------------------- Boutiques

/** Enregistre un vendeur, ou change ce que tu as choisi pour lui (favori, surnom). Un champ `undefined` est retiré. */
export function garderBoutique(b, plus = {}) {
  const cle = `${b.plateforme}:${b.id}`;
  const garde = etat.perso.boutiques[cle];
  return modifier('boutiques', cle, { plateforme: b.plateforme, id: b.id, nom: b.nom, t: Date.now(), ...garde, logo: b.logo ?? garde?.logo, ...plus });
}

/** Un vendeur en favori est aussi enregistré. Si tu enlèves le favori, il reste enregistré. */
export function basculerBoutiqueFavorite(b) {
  const garde = etat.perso.boutiques[`${b.plateforme}:${b.id}`];
  if (!garde?.favori) {
    annoncer('Boutique ajoutée à tes favoris');
    return garderBoutique(b, { favori: Date.now() });
  }
  annoncer('Retirée de tes favoris', { texte: 'Annuler', faire: () => garderBoutique(b, { favori: garde.favori }) });
  return garderBoutique(b, { favori: undefined });
}

// ---------------------------------------------------------------- Articles

export const cleArticle = a => `${a.plateforme}:${a.empreinte ?? a.id}`;

/** Retrouve la clé d'un favori, même si l'article a été ouvert par un autre chemin. */
export function cleFavori(a) {
  const { favoris } = etat.perso;
  const cle = cleArticle(a);
  if (favoris[cle]) return cle;
  return Object.keys(favoris).find(c => favoris[c].plateforme === a.plateforme && favoris[c].id === a.id) ?? null;
}

/** Résumé d'un article, assez petit pour être gardé dans tes données. */
export const resumer = (a, boutique) => ({
  plateforme: a.plateforme, id: a.id, empreinte: a.empreinte, titre: { zh: a.titre.zh, en: a.titre.en }, image: a.image ?? a.images?.[0] ?? null,
  prix: a.prix ?? null, boutique: boutique?.id ? { plateforme: boutique.plateforme, id: boutique.id, nom: boutique.nom } : null, t: Date.now(),
});

export function basculerFavori(a, boutique) {
  const cle = cleFavori(a);
  if (!cle) return modifier('favoris', cleArticle(a), resumer(a, boutique));
  const garde = etat.perso.favoris[cle];
  annoncer('Retiré de tes favoris', { texte: 'Annuler', faire: () => modifier('favoris', cle, garde) });
  return modifier('favoris', cle, null);
}

// ---------------------------------------------------------------- Wishlist

/** À quel point tu en as envie. C'est aussi la taille de sa photo dans la wishlist. */
export const ENVIES = { 3: "J'en rêve", 2: "J'aime beaucoup", 1: 'Peut-être' };
export const niveau = a => (Object.hasOwn(ENVIES, a.envie) ? a.envie : 2);

/** Ta wishlist, du plus récent au plus ancien, sans ce que tu as déjà acheté. */
export const envies = () => recents('liste').filter(a => !a.achete);

/** Un article n'est qu'une fois dans la wishlist : on le retrouve même si la taille ou l'identifiant a changé. */
export function envieDe(a) {
  return recents('liste').find(x => x.plateforme === a.plateforme && (x.id === a.id || (!!a.empreinte && x.empreinte === a.empreinte))) ?? null;
}

const sansCle = ({ cle: _, ...a }) => a;
/** Change une envie déjà notée. Un champ `undefined` est retiré. */
export const changerEnvie = (a, plus) => (etat.perso.liste[a.cle] ? modifier('liste', a.cle, { ...etat.perso.liste[a.cle], ...plus }) : undefined);

/** Ajoute un article, avec sa taille si elle est choisie : `choix` = { modele, variante, varianteOriginale, prix }. */
export function souhaiter(a, boutique, choix = {}) {
  const deja = envieDe(a);
  const { quantite: _, achete: __, repere: ___, ...avant } = deja ? sansCle(deja) : {};
  return modifier('liste', deja?.cle ?? `${cleArticle(a)}:`, { envie: 2, ...avant, ...resumer(a, boutique), ...choix, t: deja && !deja.achete ? deja.t : Date.now() });
}

export function retirerEnvie(a, message = 'Retiré de ta wishlist') {
  const garde = etat.perso.liste[a.cle];
  if (!garde) return undefined;
  annoncer(message, { texte: 'Annuler', faire: () => modifier('liste', a.cle, garde) });
  return modifier('liste', a.cle, null);
}

// ---------------------------------------------------------------- Prix

/** Convertit des yuans en euros avec le taux du jour, plus ta marge éventuelle. `null` si le taux est inconnu. */
export const enEuros = yuans => (etat.taux && yuans !== null && yuans !== undefined ? yuans * etat.taux.eur * (1 + reglage('marge') / 100) : null);
export const enYuans = euros => (etat.taux ? euros / (etat.taux.eur * (1 + reglage('marge') / 100)) : null);

export const ecrireEuros = (v, decimales = 2) => `${ecrireNombre(v, decimales)}\u00a0€`;
/** « 129 ¥ », ou « 12,5 ¥ » s'il y a des centimes. */
export const ecrireYuans = v => `${ecrireNombre(v, 2).replace(/,?0+$/, '')} ¥`;

/** Prix principal d'un article. Les prix des listes Taobao sont approximatifs : on les arrondit. */
export function ecrirePrix(yuans, { approximatif = false } = {}) {
  if (yuans === null || yuans === undefined) return 'Prix sur la fiche';
  const euros = enEuros(yuans);
  if (euros === null) return ecrireYuans(yuans);
  return approximatif && euros >= 10 ? `≈ ${ecrireEuros(euros, 0)}` : (approximatif ? '≈ ' : '') + ecrireEuros(euros);
}
