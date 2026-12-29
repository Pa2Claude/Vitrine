/** Accueil : tes vendeurs en ronds, puis pour chacun ses derniers articles, éclairés par leurs propres photos. */
import { suivre } from '../api.js';
import { avatar, langue, nomDe } from '../avatar.js';
import { cartesVides, creerCarte, lienBoutique, rangee, reserveDeCartes } from '../carte.js';
import { aligner, h, icone, photo, pluriel } from '../dom.js';
import { etat, garderBoutique, recents, vendeurs } from '../etat.js';
import { vignette } from '../images.js';
import { PLATEFORMES } from '../liens.js';

const resumes = new Map(); // gardés pendant la visite : l'accueil se réaffiche complet

/** Un vendeur : son rond en haut de la page, et sa vitrine avec ses derniers articles. */
function presenter(b) {
  const { piste, fleches, verifier } = rangee();
  const carte = reserveDeCartes();
  const boutique = { plateforme: b.plateforme, id: b.id, nom: b.nom };
  const rond = h('a.bulle', { href: lienBoutique(b) });
  const qui = h('a.qui', { href: lienBoutique(b) });
  const lumiere = h('div.lumiere', { 'aria-hidden': 'true' });
  let montre = null;

  function dessiner(r, fini = false) {
    boutique.nom = r?.nom || b.nom || `Boutique ${b.id}`;
    const vendeur = { ...b, nom: boutique.nom, logo: r?.logo ?? b.logo };
    const articles = r?.articles ?? [];
    const enAttente = !fini && !articles.length && !r?.aJour;
    const neuf = r?.nouveaux > 0;
    const infos = [
      vendeur.surnom && vendeur.nom, PLATEFORMES[b.plateforme],
      r && r.total !== null ? pluriel(r.total, 'article') : enAttente ? 'Chargement…' : "N'a pas pu être chargé",
    ].filter(Boolean).join(' · ');
    const signature = JSON.stringify([vendeur.nom, vendeur.logo, r?.nouveaux, infos]);
    if (signature !== montre) {
      montre = signature;
      rond.replaceChildren(avatar(vendeur, { neuf }), h('span.nom', { lang: langue(nomDe(vendeur)) }, nomDe(vendeur)));
      qui.replaceChildren(avatar(vendeur), h('span', null,
        h('h2', { lang: langue(nomDe(vendeur)) }, nomDe(vendeur), b.favori && icone('coeur')),
        h('span.infos', null, infos, neuf && h('span.neuf-texte', null, ` · ${pluriel(r.nouveaux, 'nouveau', 'nouveaux')}`))));
    }
    if (articles.length && !lumiere.firstChild) lumiere.append(h('div', null, articles.slice(0, 6).filter(a => a.image).map(a => photo(vignette(a.image), { secours: a.image }))));
    aligner(piste, enAttente ? cartesVides(7) : articles.map(a => carte(a, { boutique })));
    piste.hidden = !enAttente && !articles.length;
    verifier();
  }

  dessiner(resumes.get(b.cle));
  const el = h('section.vitrine', null, lumiere,
    h('div.vitrine-tete', null, qui, fleches, h('a.bouton', { href: lienBoutique(b), 'aria-label': `Tout voir chez ${nomDe(b)}` }, 'Tout voir')),
    piste);
  return { el, rond, dessiner };
}

export function accueil(ctx) {
  ctx.titre('Vitrine');
  const miens = vendeurs();
  const presents = new Map(miens.map(b => [b.cle, presenter(b)]));
  const eclairer = () => ctx.lueur(miens.flatMap(b => resumes.get(b.cle)?.articles?.slice(0, 3).map(a => a.image) ?? []));

  if (miens.length) {
    eclairer();
    const finir = () => { for (const [cle, v] of presents) v.dessiner(resumes.get(cle), true); };
    suivre('/api/resume', m => {
      if (m.e === 'fin') return finir();
      const cle = `${m.plateforme}:${m.id}`;
      resumes.set(cle, m);
      // Le logo du vendeur est gardé avec lui, pour les autres pages.
      if (m.logo && etat.perso.boutiques[cle] && etat.perso.boutiques[cle].logo !== m.logo) garderBoutique(m);
      presents.get(cle)?.dessiner(m);
      eclairer();
    }, ctx.signal).catch(e => { if (e.name !== 'AbortError') finir(); });
  }

  const vus = recents('vus').slice(0, 16);
  const recemment = rangee(vus.map(a => creerCarte(a, { boutique: a.boutique })));
  const chercher = () => document.getElementById('q').focus();
  return h('div.page', null,
    h('header.titre-page', null,
      h('h1', null, 'Tes vendeurs'),
      h('button', { type: 'button', 'data-capture': '' }, icone('capture'), 'Nom en chinois ? Mets une capture')),
    !etat.taux && h('p.note', null, "Le taux de change n'a pas pu être lu : les prix s'affichent en yuans pour l'instant."),
    miens.length > 0 && h('nav.bulles', { 'aria-label': 'Tes vendeurs' },
      [...presents.values()].map(v => v.rond),
      h('button.bulle.ajouter', { type: 'button', onclick: chercher }, h('span.avatar', null, icone('plus')), 'Ajouter')),
    miens.length
      ? h('div.vitrines', null, [...presents.values()].map(v => v.el))
      : h('div.panneau', null, h('h2', null, 'Ajoute ton premier vendeur'),
        h('p', null, 'Colle un lien Weidian, Taobao, Yupoo ou Kakobuy dans la recherche, ou tape le nom d’un vendeur. Dans sa boutique, appuie sur « Enregistrer » : il s’installera ici.'),
        h('div.actions', null, h('button.principal', { type: 'button', onclick: chercher }, icone('loupe'), 'Chercher un vendeur'),
          etat.local && h('a.bouton', { href: '/reglages' }, 'Reprendre mes données d’un autre PC'))),
    vus.length > 0 && h('section.rayon', null, h('div.rayon-tete', null, h('h2', null, 'Vus récemment'), recemment.fleches), recemment.piste));
}
