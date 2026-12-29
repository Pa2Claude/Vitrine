/** Favoris : tes boutiques préférées, puis les articles mis de côté avec le cœur. */
import { avatar, langue, nomDe } from '../avatar.js';
import { creerCarte, lienBoutique } from '../carte.js';
import { h, icone, pluriel } from '../dom.js';
import { basculerBoutiqueFavorite, observer, recents, vendeurs } from '../etat.js';
import { PLATEFORMES } from '../liens.js';
import { panneau } from './panneau.js';

/** Une boutique favorite, avec son cœur. */
const boutiqueFavorite = b => h('div.boutique-favorite', null,
  avatar(b),
  h('div', null,
    h('h3', null, h('a.couvre', { href: lienBoutique(b), lang: langue(nomDe(b)) }, nomDe(b))),
    h('p.infos', null, [b.surnom && b.nom, PLATEFORMES[b.plateforme]].filter(Boolean).join(' · '))),
  h('button.retirer-coeur', { type: 'button', 'aria-pressed': 'true', 'aria-label': `Retirer ${nomDe(b)} des favoris`, onclick: () => basculerBoutiqueFavorite(b) }, icone('coeur')));

export function favoris(ctx) {
  ctx.titre('Favoris');
  const zone = h('div.page');
  const dessiner = () => {
    const boutiques = vendeurs().filter(b => b.favori);
    const articles = recents('favoris');
    ctx.lueur(articles.map(a => a.image));
    zone.replaceChildren(...[
      h('h1', null, 'Favoris'),
      boutiques.length > 0 && h('section', null, h('h2', null, pluriel(boutiques.length, 'boutique')), h('div.boutiques', null, boutiques.map(boutiqueFavorite))),
      articles.length > 0 && h('section', null, h('h2', null, pluriel(articles.length, 'article')), h('div.grille', null, articles.map(a => creerCarte(a, { boutique: a.boutique, nomBoutique: true })))),
      !boutiques.length && !articles.length && panneau({
        titre: 'Aucun favori pour l’instant', texte: 'Appuie sur le cœur d’une boutique ou d’un article pour le garder ici.',
        actions: [h('a.bouton.principal', { href: '/' }, 'Voir mes vendeurs')],
      }),
    ].filter(Boolean));
  };
  dessiner();
  observer(r => { if (['favoris', 'boutiques', 'tout'].includes(r)) dessiner(); }, ctx.signal);
  return zone;
}
