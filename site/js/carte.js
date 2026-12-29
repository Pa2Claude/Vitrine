/** Carte d'un article, dans une boutique, une recherche ou les favoris. */
import { basculerFavori, cleFavori, ecrirePrix, ecrireYuans, etat, observer } from './etat.js';
import { h, icone, photo, pluriel } from './dom.js';
import { vignette } from './images.js';
import { boutonKakobuy } from './kakobuy.js';
import { titreCarte, traductionUtile, traduireTitre } from './titres.js';

/** Adresse de la fiche. Pour Taobao, on garde de quoi retrouver l'article si son identifiant change. */
export function lienArticle(a, idBoutique) {
  const base = `/article/${a.plateforme}/${encodeURIComponent(a.id)}`;
  if (a.plateforme !== 'taobao' || !idBoutique || !a.empreinte) return base;
  return `${base}?${new URLSearchParams({ b: idBoutique, e: a.empreinte })}`;
}

export const lienBoutique = b => `/boutique/${b.plateforme}/${b.id}`;

/** Le nom du vendeur, qui mène chez lui. */
export const puceVendeur = b => b?.id && h('a.puce-vendeur', { href: lienBoutique(b) }, etat.perso.boutiques[`${b.plateforme}:${b.id}`]?.surnom || b.nom);

// Seuls les titres vraiment regardés sont envoyés à la traduction.
const aTraduire = new WeakMap();
const veilleur = new IntersectionObserver(entrees => {
  for (const { isIntersecting, target } of entrees) {
    if (!isIntersecting) continue;
    veilleur.unobserve(target);
    const { a, titre } = aTraduire.get(target);
    traduireTitre(a, () => { titre.textContent = titreCarte(a); });
  }
}, { rootMargin: '100px' });

/** Traduit le titre `titre` de l'article `a` quand `el` arrive à l'écran. */
export function traduireAlEcran(el, a, titre) {
  if (!traductionUtile(a)) return;
  aTraduire.set(el, { a, titre });
  veilleur.observe(el);
}

// Un même article peut apparaître à plusieurs endroits : tous ses cœurs changent ensemble.
observer(rubrique => {
  if (rubrique === 'favoris') for (const b of document.querySelectorAll('.favori')) b.dispatchEvent(new Event('change'));
});

export function boutonFavori(a, boutique) {
  const bouton = h('button.favori', { type: 'button' }, icone('coeur'));
  const dessiner = () => {
    const actif = !!cleFavori(a);
    bouton.setAttribute('aria-pressed', actif);
    bouton.setAttribute('aria-label', actif ? 'Retirer des favoris' : 'Ajouter aux favoris');
  };
  bouton.addEventListener('click', () => basculerFavori(a, boutique));
  bouton.addEventListener('change', dessiner);
  dessiner();
  return bouton;
}

/** La photo d'un article, avec ce qu'il faut savoir d'un coup d'œil : nouveau, moins cher ou épuisé. */
export function photoArticle(a, taille) {
  const baisse = a.prixAvant && a.prix < a.prixAvant && Math.round(100 * (1 - a.prix / a.prixAvant));
  return h('span.carte-photo', null,
    photo(vignette(a.image, taille), { secours: a.image }),
    a.stock === 0 ? h('span.badge.fini', null, 'Épuisé')
      : baisse ? h('span.badge.baisse', null, `−${baisse} %`) : a.nouveau && h('span.badge', null, 'Nouveau'));
}

/** Le prix à gauche, Kakobuy à droite. */
export function lignePrix(a) {
  const connu = a.prix !== null && a.prix !== undefined;
  return h('div.carte-prix', null,
    h(connu ? 'strong' : 'strong.sans-prix', null, ecrirePrix(a.prix, { approximatif: a.plateforme === 'taobao' })),
    boutonKakobuy(a, 'a.kako-petit', 'Kakobuy'));
}

export function creerCarte(a, { boutique, nomBoutique = false } = {}) {
  // Le lien du titre couvre toute la carte ; le cœur, le vendeur et le bouton Kakobuy sont posés par-dessus.
  const titre = h('a.carte-titre', { href: lienArticle(a, boutique?.id) }, titreCarte(a));
  const details = [
    a.prixAvant && h('s', { title: a.prix < a.prixAvant ? 'Le prix a baissé' : 'Le prix a monté' }, ecrirePrix(a.prixAvant, { approximatif: a.plateforme === 'taobao' })),
    a.prix !== null && a.prix !== undefined && ecrireYuans(a.prix),
    a.ventes > 0 && pluriel(a.ventes, 'vendu'),
  ].filter(Boolean);
  const el = h('article.carte', a.stock === 0 ? { class: 'epuise' } : null,
    photoArticle(a), titre, lignePrix(a),
    details.length > 0 && h('p.carte-details', null, details.flatMap((d, i) => (i ? [' · ', d] : [d]))),
    nomBoutique && puceVendeur(boutique),
    boutonFavori(a, boutique));
  traduireAlEcran(el, a, titre);
  return el;
}

/** Garde les cartes déjà dessinées : quand une liste est mise à jour, les photos ne clignotent pas. */
export function reserveDeCartes() {
  const cartes = new Map(); // clé → { el, signature }
  return (a, options) => {
    const cle = [a.plateforme, a.empreinte ?? a.id, options.boutique?.id].join(':');
    const signature = [a.id, a.prix, a.prixAvant, a.stock, a.nouveau, a.image, a.titre.fr].join('|');
    const garde = cartes.get(cle);
    if (garde?.signature === signature) return garde.el;
    const el = creerCarte(a, options);
    cartes.set(cle, { el, signature });
    return el;
  };
}

/** Des cartes grises, affichées pendant un chargement. */
export const cartesVides = n => Array.from({ length: n }, () => h('div.carte.vide', { 'aria-hidden': 'true' }, h('span.carte-photo'), h('span.barre-vide.courte'), h('span.barre-vide')));

/** Mesurer oblige le navigateur à recalculer toute la page : les rangées se mesurent ensemble, une seule fois par image affichée. */
const aMesurer = new Set();
function mesurerBientot(mesurer) {
  if (!aMesurer.size) {
    requestAnimationFrame(() => {
      const suites = [...aMesurer].map(f => f());
      aMesurer.clear();
      for (const suite of suites) suite();
    });
  }
  aMesurer.add(mesurer);
}

/** Rangée qui défile de côté : au doigt, ou avec deux flèches pour la souris. */
export function rangee(contenu = [], balise = 'div.bande', proprietes = null) {
  const piste = h(balise, proprietes, contenu);
  const fleche = (sens, nom) => h('button', {
    type: 'button', tabindex: -1,
    onclick: () => piste.scrollBy({ left: sens * piste.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }),
  }, icone(nom));
  const [avant, apres] = [fleche(-1, 'retour'), fleche(1, 'suivant')];
  // Au clavier, on passe d'un élément à l'autre : ces flèches ne servent qu'à la souris.
  const fleches = h('div.fleches', { 'aria-hidden': 'true' }, avant, apres);
  const mesurer = () => {
    const [ou, reste] = [piste.scrollLeft, piste.scrollWidth - piste.clientWidth];
    return () => {
      fleches.hidden = reste < 4;
      avant.disabled = ou < 4;
      apres.disabled = ou > reste - 4;
    };
  };
  const verifier = () => mesurerBientot(mesurer);
  piste.addEventListener('scroll', verifier, { passive: true });
  new ResizeObserver(verifier).observe(piste);
  return { piste, fleches, verifier };
}
