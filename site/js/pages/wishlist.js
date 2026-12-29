/** Wishlist : ce dont tu as envie. Plus tu en as envie, plus la photo est grande. */
import { suivre } from '../api.js';
import { lienArticle, lignePrix, photoArticle, puceVendeur, traduireAlEcran } from '../carte.js';
import { aligner, annoncer, copier, h, icone, lienExterne, photo, pluriel } from '../dom.js';
import { changerEnvie, ecrireEuros, ecrirePrix, ENVIES, enEuros, envies, etat, niveau, observer, recents, retirerEnvie } from '../etat.js';
import { EN_GRAND, vignette } from '../images.js';
import { lienOrigine } from '../liens.js';
import { estimerTaxes, PAGE_CONTREFACON, PAGE_DOUANE } from '../taxes.js';
import { titreCarte, typeDe } from '../titres.js';
import { panneau } from './panneau.js';

const jour = instant => new Date(instant).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

/** Où en est chaque article chez son vendeur : { stock, disparu, prix, avant, pareil }. Le serveur le dit à l'ouverture de la page. */
const nouvelles = new Map();

/** Trois étoiles à toucher : l'envie change, et la photo change de taille. */
function etoiles(a) {
  const actuel = niveau(a);
  return h('div.etoiles', { role: 'group', 'aria-label': 'À quel point tu en as envie' }, [1, 2, 3].map(n => h('button', {
    type: 'button', title: ENVIES[n], 'aria-label': ENVIES[n], 'aria-pressed': String(n === actuel), class: n <= actuel ? 'pleine' : null,
    onclick: () => { if (n !== actuel) changerEnvie(a, { envie: n }); },
  }, icone('etoile'))));
}

/** Ce qui a changé chez le vendeur depuis que tu l'as ajouté. */
function raconter({ plateforme }, { stock, disparu, prix, avant }) {
  if (disparu) return "Il n'est plus dans la boutique du vendeur";
  if (stock === 0) return 'Épuisé chez le vendeur';
  if (!avant) return null;
  const ecrire = p => ecrirePrix(p, { approximatif: plateforme === 'taobao' });
  return `Le prix a ${prix < avant ? 'baissé' : 'monté'} : ${ecrire(avant)} → ${ecrire(prix)}`;
}

/** Une envie. `signature` dit si elle a changé : sinon, on garde la même carte et la photo ne clignote pas. */
function carteEnvie(a) {
  const lien = lienArticle(a, a.boutique?.id);
  const titre = h('a.carte-titre', { href: lien }, titreCarte(a));
  const n = nouvelles.get(a.cle) ?? {};
  const baisse = !!n.avant && n.prix < n.avant;
  const info = raconter(a, n);
  const note = h('input', { type: 'text', maxlength: 120, placeholder: 'Ta note : pour qui, avec quoi…', 'aria-label': 'Ta note', value: a.note ?? null });
  const formulaire = h('form.note-envie', { hidden: true, onsubmit: e => { e.preventDefault(); changerEnvie(a, { note: note.value.trim() || undefined }); } }, note, h('button.principal', { type: 'submit' }, 'OK'));
  const origine = lienOrigine('article', a.plateforme, a.id);
  const el = h('article.carte.envie', { class: n.stock === 0 || n.disparu ? 'epuise' : null },
    photoArticle({ image: a.image, stock: n.stock, prix: n.prix, prixAvant: n.avant }, niveau(a) > 2 ? EN_GRAND : undefined),
    etoiles(a),
    titre, lignePrix(n.pareil ? { ...a, prix: n.prix } : a),
    h('div.envie-suite', null,
      h('p.envie-choix', null, a.variante ? h('span', { title: a.varianteOriginale }, a.variante) : h('a', { href: lien }, 'Choisir ma taille')),
      info && h(baisse ? 'p.envie-info.baisse' : 'p.envie-info', null, info),
      a.note && h('p.envie-note', null, a.note),
      formulaire,
      h('div.envie-bas', null,
        puceVendeur(a.boutique),
        h('div.actions', null,
          h('button', { type: 'button', onclick: () => { changerEnvie(a, { achete: Date.now() }); annoncer('Bien joué ! Rangé dans « Déjà achetés ».', { texte: 'Annuler', faire: () => changerEnvie(a, { achete: undefined }) }); } }, icone('valide'), 'Acheté'),
          h('details.plus', null,
            h('summary', { 'aria-label': `Plus de choix pour ${titreCarte(a)}` }, icone('autres')),
            h('div', null,
              h('button', { type: 'button', onclick: () => { formulaire.hidden = false; note.focus(); } }, icone('crayon'), a.note ? 'Changer la note' : 'Ajouter une note'),
              origine && h('button', { type: 'button', onclick: () => copier(origine, 'Lien copié') }, icone('copier'), 'Copier le lien'),
              h('button', { type: 'button', onclick: () => retirerEnvie(a) }, icone('corbeille'), 'Retirer')))))));
  traduireAlEcran(el, a, titre);
  return el;
}

/** Ce que tu as acheté reste en souvenir, en petit. */
const dejaAchete = a => h('li', null,
  h('a.achete-photo', { href: lienArticle(a, a.boutique?.id), tabindex: -1, 'aria-hidden': 'true' }, photo(vignette(a.image, 200), { secours: a.image })),
  h('p', null, h('a', { href: lienArticle(a, a.boutique?.id) }, titreCarte(a)), h('span.infos', null, [a.variante, `acheté le ${jour(a.achete)}`].filter(Boolean).join(' · '))),
  h('div.actions', null,
    h('button', { type: 'button', onclick: () => changerEnvie(a, { achete: undefined, repere: undefined, t: Date.now() }) }, "J'en veux encore"),
    h('button.carre', { type: 'button', 'aria-label': `Retirer ${titreCarte(a)}`, onclick: () => retirerEnvie(a, 'Retiré') }, icone('corbeille'))));

/** Pour rêver un peu, ou pas : le total, avec une idée des taxes. */
function toutPrendre(articles) {
  const yuans = articles.reduce((s, a) => s + (a.prix ?? 0), 0);
  const euros = enEuros(yuans);
  if (!euros) return null;
  const types = new Set(articles.map(typeDe)).size;
  const taxes = estimerTaxes(euros, types);
  const douane = taxes.frais + (taxes.droits ?? 0);
  const ligne = (nom, v) => h('div', null, h('dt', null, nom), h('dd', null, v));
  return h('details.tout', null,
    h('summary', null, `Et si tu prenais tout ? ≈ ${ecrireEuros(euros)}`),
    h('div', null,
      h('dl', null,
        ligne(pluriel(articles.length, 'article'), ecrireEuros(euros)),
        ligne('TVA 20 %', `≈ ${ecrireEuros(taxes.tva)}`),
        ligne(`Douane, ${pluriel(types, "type d'article", "types d'articles")}`, `≈ ${ecrireEuros(douane)}`),
        ligne('Avec les taxes', `≈ ${ecrireEuros(euros + taxes.tva + douane)}`)),
      taxes.droits === null && h('p.note', null, "Au-dessus de 150 € par colis, la douane ajoute un pourcentage qui dépend de l'article. Il n'est pas compté ici."),
      h('p.note', null, "À ajouter : la livraison (la TVA s'y applique aussi) et les frais de Kakobuy. Si Kakobuy te propose un envoi « taxes comprises », ne compte pas les taxes deux fois. ", lienExterne('a', PAGE_DOUANE, 'Règles de la douane')),
      h('p.note', null, "La douane peut confisquer une contrefaçon et demander une amende d'une à deux fois sa valeur. ", lienExterne('a', PAGE_CONTREFACON, 'En savoir plus'))));
}

/** La wishlist en texte, à coller dans un message. */
function enTexte(articles) {
  const lignes = articles.map(a => [`${titreCarte(a)}${a.variante ? ` (${a.variante})` : ''}, ${ecrirePrix(a.prix, { approximatif: a.plateforme === 'taobao' })}`, lienOrigine('article', a.plateforme, a.id) ?? a.titre.zh].filter(Boolean).join('\n'));
  return ['Ma wishlist', ...lignes].join('\n\n');
}

function parBoutique(articles) {
  const groupes = new Map();
  for (const a of articles) {
    const titre = a.boutique?.nom ?? 'Autres';
    if (!groupes.has(titre)) groupes.set(titre, { cle: titre, titre, articles: [] });
    groupes.get(titre).articles.push(a);
  }
  return [...groupes.values()];
}

const RANGEMENTS = {
  envie: { nom: 'Par envie', groupes: l => [3, 2, 1].map(n => ({ cle: n, titre: ENVIES[n], articles: l.filter(a => niveau(a) === n) })) },
  boutique: { nom: 'Par boutique', groupes: parBoutique },
  prix: { nom: 'Par prix', groupes: l => [{ cle: 'prix', titre: null, articles: [...l].sort((a, b) => (a.prix ?? Infinity) - (b.prix ?? Infinity)) }] },
};
let rangement = 'envie'; // gardé pendant la visite

export function wishlist(ctx) {
  ctx.titre('Wishlist');
  const cartes = new Map(); // clé → { el, signature }
  const garder = a => {
    const { t: _, ...utile } = a;
    const signature = JSON.stringify([utile, nouvelles.get(a.cle)]);
    if (cartes.get(a.cle)?.signature !== signature) cartes.set(a.cle, { el: carteEnvie(a), signature });
    return cartes.get(a.cle).el;
  };
  const compte = h('p.infos', { role: 'status' });
  const choix = h('select', { 'aria-label': 'Ranger', onchange: () => { rangement = choix.value; dessiner(); } },
    Object.entries(RANGEMENTS).map(([cle, { nom }]) => h('option', { value: cle, selected: cle === rangement }, nom)));
  const outils = h('div.actions', null, choix, h('button', { type: 'button', onclick: () => copier(enTexte(envies()), 'Wishlist copiée : colle-la dans un message') }, icone('copier'), 'Copier pour partager'));
  const tete = h('header.titre-page', null, h('div', null, h('h1', null, 'Wishlist'), compte), outils);
  const sections = new Map(); // clé de groupe → { el, titre, grille }
  const section = ({ cle, titre }) => {
    if (!sections.has(cle)) {
      const grille = h('div.envies');
      sections.set(cle, { grille, el: h('section', { 'aria-label': titre ?? 'Tes envies' }, titre && h('h2', null, titre), grille) });
    }
    return sections.get(cle);
  };
  const achetes = h('details.achetes');
  const zone = h('div.page');

  function dessiner() {
    const articles = envies();
    const finis = recents('liste').filter(a => a.achete).sort((a, b) => b.achete - a.achete);
    outils.hidden = !articles.length;
    ctx.lueur(articles.map(a => a.image));
    compte.textContent = articles.length ? `${pluriel(articles.length, 'envie')}, plus tu mets d'étoiles, plus c'est grand` : '';
    const groupes = RANGEMENTS[rangement].groupes(articles).filter(g => g.articles.length);
    const ouvert = achetes.open;
    if (finis.length) achetes.replaceChildren(h('summary', null, `Déjà achetés (${finis.length})`), h('ul', null, finis.map(dejaAchete)));
    achetes.open = ouvert;
    aligner(zone, [
      tete,
      ...groupes.map(g => {
        const s = section(g);
        s.grille.dataset.envie = rangement === 'envie' ? g.cle : 2;
        aligner(s.grille, g.articles.map(garder));
        return s.el;
      }),
      !articles.length && vide,
      articles.length > 0 && toutPrendre(articles),
      finis.length > 0 && achetes,
    ].filter(Boolean));
  }
  const vide = panneau({
    titre: 'Rien pour l’instant',
    texte: 'Ouvre un article qui te plaît et appuie sur « Ajouter à ma wishlist ». Choisis sa taille, note ce que tu veux, et achète-le quand tu es prêt.',
    actions: [h('a.bouton.principal', { href: '/' }, 'Aller voir mes vendeurs'), h('a.bouton', { href: '/favoris' }, 'Piocher dans mes favoris')],
  });
  dessiner();
  observer(r => { if (['liste', 'tout', 'boutiques'].includes(r)) dessiner(); }, ctx.signal);
  if (envies().length) {
    suivre('/api/envies', m => {
      for (const [cle, etat] of Object.entries(m.etats ?? {})) if (etat) nouvelles.set(cle, etat);
      dessiner();
    }, ctx.signal).catch(() => {}); // sans nouvelles, la wishlist reste comme tu l'as laissée
  }
  return zone;
}
