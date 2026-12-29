/** Ce qui a été tapé ou collé : on ouvre directement si on sait où aller, sinon on montre les résultats. */
import { lire } from '../api.js';
import { ecrirePrix, etat } from '../etat.js';
import { cartesVides, lienBoutique, reserveDeCartes } from '../carte.js';
import { h, icone, lienExterne, photo } from '../dom.js';
import { vignette } from '../images.js';
import { boutonKakobuy } from '../kakobuy.js';
import { analyser, PLATEFORMES } from '../liens.js';
import { simplifier } from '../titres.js';
import { aucunDEux, carteVendeur, chercherVendeur, manques, nomsProches, placeVendeur, trier } from '../vendeurs.js';
import { panneau } from './panneau.js';

const page = (...contenu) => h('div.page', null, contenu);

function destination(r) {
  if (r.type === 'boutique' && PLATEFORMES[r.plateforme]) return lienBoutique(r);
  if (r.type === 'article' && r.plateforme !== 'xianyu') return `/article/${r.plateforme}/${encodeURIComponent(r.id)}`;
  return null;
}

/** Une boutique ou un article proposé dans une liste de choix. */
function proposition(r) {
  const nature = r.type === 'boutique' ? 'Boutique' : 'Article';
  return h('a.proposition', { href: destination(r) },
    h('span.vignette', null, r.image ? photo(vignette(r.image, 200), { secours: r.image }) : icone(r.type === 'boutique' ? 'boutique' : 'article')),
    h('span', null, h('strong', null, r.nom ?? `${nature} ${r.id}`), h('span.infos', null, `${nature} ${PLATEFORMES[r.plateforme]}${r.prix ? ' · ' + ecrirePrix(r.prix) : ''}`)));
}

const EXPLICATIONS = {
  'code-taobao': () => ({
    titre: "Ce code s'ouvre seulement dans l'appli Taobao",
    texte: ["Les codes du style ￥AbC123￥ ne contiennent pas l'adresse de l'article.", "Demande plutôt le lien au vendeur, ou cherche dans le message une adresse qui commence par https://."],
  }),
  'boutique-1688': r => ({
    titre: 'Les boutiques 1688 demandent un compte',
    texte: "Je ne peux pas lister leurs articles. En revanche, si tu colles le lien d'un article 1688, je t'affiche sa fiche et son prix.",
    actions: [lienExterne('a.bouton', r.url, icone('externe'), 'Ouvrir sur 1688')],
  }),
  inconnu: r => ({
    titre: `Je ne sais pas lire ${r.hote}`,
    texte: ['Vitrine ouvre les liens Weidian, Taobao, Tmall, 1688, Yupoo et Kakobuy.', "Si cette page donne le nom d'un vendeur, tape son nom dans la barre de recherche."],
    actions: [lienExterne('a.bouton', r.url, icone('externe'), 'Ouvrir ce lien')],
  }),
  article: r => ({
    titre: "Xianyu ne peut pas s'afficher ici",
    texte: "C'est le site d'occasion de Taobao, et il demande un compte. Tu peux quand même essayer ce lien dans Kakobuy.",
    actions: [boutonKakobuy(r, 'a.kako', 'Copier et ouvrir Kakobuy', icone('externe'))],
  }),
};

const expliquer = r => panneau({ seul: true, ...(EXPLICATIONS[r.type] ?? EXPLICATIONS.inconnu)(r) });

function montrerYupoo(r) {
  if (r.trouves.length) {
    return page(
      h('h1', null, r.titre),
      h('p', null, `Cet album Yupoo mène à ${r.trouves.length > 1 ? 'ces liens' : 'ce lien'} :`),
      h('div.propositions', null, r.trouves.filter(destination).map(proposition)));
  }
  return page(panneau({
    seul: true,
    titre: 'Cet album ne donne pas de lien d’achat',
    texte: ["Yupoo sert seulement à montrer des photos. Le vendeur donne ses liens ailleurs : dans la description de l'album, sur TikTok ou par message.", 'Si tu connais le nom de sa boutique, tape-le dans la barre de recherche.'],
    actions: [lienExterne('a.bouton', r.url, icone('externe'), "Ouvrir l'album")],
  }));
}

/** Demande au serveur de suivre un lien court, un numéro seul, un album… */
function resoudre(ctx, saisie) {
  const zone = page(h('p.attente', { role: 'status' }, 'Je regarde où mène ce lien…'));
  lire('/api/ouvrir?q=' + encodeURIComponent(saisie), ctx.signal).then(r => {
    const seul = r.type === 'yupoo' && r.trouves.length === 1 ? r.trouves[0] : r;
    const vers = destination(seul);
    if (vers) return ctx.remplacer(vers);
    if (r.type === 'yupoo') return zone.replaceWith(montrerYupoo(r));
    if (r.type === 'choix') {
      return zone.replaceWith(page(
        h('h1', null, 'Ce numéro correspond à plusieurs choses'),
        h('p', null, 'Laquelle cherches-tu ?'),
        h('div.propositions', null, r.choix.map(proposition))));
    }
    zone.replaceChildren(expliquer(r));
  }).catch(e => {
    if (e.name !== 'AbortError') zone.replaceChildren(panneau({ seul: true, titre: "Je n'ai pas pu ouvrir ce lien", texte: e.message, alerte: true }));
  });
  return zone;
}

const chercherSurLeWeb = nom => `https://www.bing.com/search?${new URLSearchParams({ q: `"${nom}" taobao` })}`;

/** Quand le nom ne donne rien, ou seulement des noms proches. */
const aide = (texte, proches) => panneau({
  titre: proches.length ? aucunDEux(proches) : `Aucun vendeur trouvé au nom de « ${texte} »`,
  texte: [
    'Vérifie que le nom est écrit comme sur la boutique, caractères chinois compris.',
    h('p', null, 'Certains vendeurs ne sortent pas avec leur nom seul. ', h('strong', null, "Mets plutôt une capture d'écran de leur boutique"), " : je lis le nom et je m'aide des articles visibles. Le lien d'un de leurs articles marche aussi."),
  ],
  actions: [
    h('button.principal', { type: 'button', 'data-capture': '' }, icone('capture'), 'Mettre une capture'),
    lienExterne('a.bouton', chercherSurLeWeb(texte), icone('externe'), 'Chercher ce nom sur le web'),
  ],
});

function chercherNom(ctx, texte) {
  const toutMontrer = ctx.query.get('tout') === '1';
  const ouvrirDirect = b => ctx.remplacer(`${lienBoutique(b)}?${new URLSearchParams({ de: texte })}`);

  // Un vendeur enregistré, retrouvé par son nom ou par le surnom que tu lui as donné.
  const miens = Object.values(etat.perso.boutiques).filter(b => [b.nom, b.surnom].some(n => n && simplifier(n) === simplifier(texte)));
  if (miens.length === 1 && !toutMontrer) return void ctx.remplacer(lienBoutique(miens[0]));

  const carteDe = reserveDeCartes();
  const etape = h('p.attente', { role: 'status' }, 'Je cherche chez Weidian et Taobao…');
  const zone = h('div.resultats');
  ctx.titre(`« ${texte} »`);

  const lancer = refaire => chercherVendeur(texte, { refaire }, r => {
    if (ctx.signal.aborted) return;
    const { exactes, proches, autres } = trier(r.boutiques);
    // Un seul vendeur porte ce nom : on y va, tout de suite s'il est déjà connu, sinon une fois la recherche finie.
    if (!toutMontrer) {
      const surs = r.fini ? exactes : exactes.filter(b => b.connue);
      if (surs.length === 1 && !r.erreur) return ouvrirDirect(surs[0]);
    }
    etape.hidden = r.fini;
    if (r.erreur) return zone.replaceChildren(panneau({ titre: "La recherche n'a pas marché", texte: r.erreur.message, alerte: true }));
    ctx.lueur([...exactes.flatMap(b => b.vignettes ?? []), ...[...r.articles.values()].map(a => a.image)]);
    const vendeurDe = new Map([...r.boutiques.values()].flatMap(b => (b.articles ?? []).map(id => [`${b.plateforme}:${id}`, b])));
    zone.replaceChildren(...[
      exactes.length > 0 && h('section', null, h('div.vendeurs', null, exactes.map(carteVendeur))),
      !r.fini && !exactes.length && placeVendeur(),
      r.fini && nomsProches(proches, { exact: exactes.length > 0 }),
      manques(r, () => lancer(true)),
      r.fini && !exactes.length && aide(texte, proches),
      r.articles.size > 0 && h('section', null, h('h2', null, 'Articles trouvés'),
        h('div.grille', null, [...r.articles.values()].map(a => carteDe(a, { boutique: vendeurDe.get(`${a.plateforme}:${a.id}`), nomBoutique: true })))),
      autres.length > 0 && h('section', null, h('h2', null, 'Vendeurs de ces articles'),
        h('div.propositions', null, autres.map(b => proposition({ ...b, type: 'boutique', image: b.logo ?? b.vignettes?.[0] })))),
      !r.fini && !r.articles.size && h('div.grille', null, cartesVides(6)),
    ].filter(Boolean));
  }, ctx.signal);
  lancer(false);

  return page(h('h1', null, `« ${texte} »`), etape, zone);
}

export function chercher(ctx) {
  const saisie = (ctx.query.get('q') ?? '').trim();
  const r = analyser(saisie);
  ctx.titre('Recherche');
  if (r.type === 'vide') return void ctx.remplacer('/');
  const vers = destination(r);
  if (vers) return void ctx.remplacer(vers);
  if (r.type === 'nom') return chercherNom(ctx, r.texte);
  if (EXPLICATIONS[r.type]) return page(expliquer(r));
  return resoudre(ctx, saisie);
}
