/** Fiche d'un article : photos, options, prix en euros, wishlist et bouton Kakobuy. */
import { lire } from '../api.js';
import { avatar, langue, nomDe } from '../avatar.js';
import { boutonFavori, creerCarte, lienBoutique, rangee } from '../carte.js';
import { annoncer, copier, h, icone, lienExterne, photo } from '../dom.js';
import { changerEnvie, cleArticle, ecrirePrix, ecrireYuans, envieDe, etat, modifier, observer, resumer, retirerEnvie, souhaiter } from '../etat.js';
import { grande, vignette } from '../images.js';
import { boutonKakobuy, chezKakobuy, commentColler } from '../kakobuy.js';
import { lienOrigine, PLATEFORMES } from '../liens.js';
import { articleEnMemoire, boutiqueEnMemoire } from '../memoire.js';
import { nomAxe, valeurFrancaise } from '../options.js';
import { titreComplet, traduire, traduireTitre, typeDe } from '../titres.js';
import { panneau, titreErreur } from './panneau.js';

// ---------------------------------------------------------------- Photos

function visionneuse(images, depart) {
  let i = depart;
  const img = h('img', { alt: '', referrerpolicy: 'no-referrer' });
  const compte = h('span.visionneuse-compte');
  const montrer = pas => {
    i = (i + pas + images.length) % images.length;
    img.src = images[i];
    compte.textContent = `${i + 1} / ${images.length}`;
  };
  const fermer = () => boite.close();
  const boite = h('dialog.visionneuse', { 'aria-label': 'Photo en grand', onclick: e => { if (e.target === boite || e.target === img) fermer(); }, onclose: () => boite.remove() },
    img, compte,
    h('button', { type: 'button', class: 'fermer', 'aria-label': 'Fermer', onclick: fermer }, icone('fermer')),
    images.length > 1 && [
      h('button', { type: 'button', class: 'avant', 'aria-label': 'Photo précédente', onclick: () => montrer(-1) }, icone('retour')),
      h('button', { type: 'button', class: 'apres', 'aria-label': 'Photo suivante', onclick: () => montrer(1) }, icone('suivant')),
    ]);
  boite.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') montrer(-1);
    if (e.key === 'ArrowRight') montrer(1);
  });
  montrer(0);
  document.body.append(boite);
  boite.showModal();
}

/** Galerie : on fait glisser les photos au doigt, ou on clique sur les miniatures et les flèches. */
function galerie(images) {
  const urls = [];
  const piste = h('div.piste');
  const miniatures = h('div.miniatures');
  const compte = h('span.galerie-compte');
  let actuelle = 0;

  const aller = n => piste.scrollTo({ left: n * piste.clientWidth, behavior: 'instant' });
  const avant = h('button.avant', { type: 'button', 'aria-label': 'Photo précédente', onclick: () => aller(actuelle - 1) }, icone('retour'));
  const apres = h('button.apres', { type: 'button', 'aria-label': 'Photo suivante', onclick: () => aller(actuelle + 1) }, icone('suivant'));

  function ajouter(url) {
    const n = urls.push(url) - 1;
    piste.append(h('button.photo-principale', { type: 'button', 'aria-label': `Agrandir la photo ${n + 1}`, onclick: () => visionneuse(urls, n) }, photo(grande(url), { paresseux: n > 0, secours: url })));
    miniatures.append(h('button', { type: 'button', 'aria-label': `Photo ${n + 1}`, onclick: () => aller(n) }, photo(vignette(url, 200), { secours: url })));
  }

  function marquer() {
    const avantCelleCi = actuelle;
    actuelle = Math.round(piste.scrollLeft / (piste.clientWidth || 1));
    const miniature = miniatures.children[actuelle];
    if (miniature && actuelle !== avantCelleCi) {
      miniatures.scrollTo({ top: miniature.offsetTop - (miniatures.clientHeight - miniature.offsetHeight) / 2, left: miniature.offsetLeft - (miniatures.clientWidth - miniature.offsetWidth) / 2 });
    }
    compte.textContent = `${actuelle + 1} / ${urls.length}`;
    avant.disabled = actuelle === 0;
    apres.disabled = actuelle >= urls.length - 1;
    miniatures.hidden = compte.hidden = avant.hidden = apres.hidden = urls.length < 2;
    [...miniatures.children].forEach((b, n) => b.setAttribute('aria-pressed', String(n === actuelle)));
    // Au clavier, une seule photo à la fois : les autres se choisissent avec les miniatures.
    [...piste.children].forEach((b, n) => { b.tabIndex = n === actuelle ? 0 : -1; });
  }

  images.forEach(ajouter);
  if (!images.length) piste.append(h('div.photo-principale', null, photo(null)));
  piste.addEventListener('scroll', marquer, { passive: true });
  marquer();
  return {
    el: h('div.galerie', null, h('div.cadre', null, piste, avant, apres, compte), miniatures),
    /** Montre la photo d'une option. Si elle n'est pas dans la galerie, elle y est ajoutée. */
    montrer(url) {
      if (!urls.includes(url)) ajouter(url);
      marquer();
      aller(urls.indexOf(url));
    },
  };
}

// ---------------------------------------------------------------- Prix, options et wishlist

/** Ce que tu avais choisi la dernière fois, si le vendeur le propose encore. */
function choixGarde(a, envie) {
  const garde = envie?.choix ?? a.modeles.find(m => envie?.cle.endsWith(`:${m.id}`))?.valeurs ?? [];
  return a.axes.map((axe, i) => (axe.valeurs.length === 1 ? axe.valeurs[0].id : axe.valeurs.find(v => v.id === garde[i])?.id ?? null));
}

/** Le prix avec le bouton Kakobuy, la wishlist, le cœur et le choix des options. */
function comptoir(ctx, a, boutique, montrerPhoto) {
  const choisis = choixGarde(a, envieDe(a));
  const prixEuros = h('strong');
  const prixYuans = h('span');
  const dispo = h('p.dispo', { role: 'status' });
  const souhait = h('button.souhait', { type: 'button', onclick: () => {
    const envie = envieDe(a);
    if (envie && !envie.achete) return void retirerEnvie(envie);
    souhaiter(a, boutique, choix());
    annoncer('Ajouté à ta wishlist', { texte: 'Voir', faire: () => document.querySelector('.menu a[href="/wishlist"]').click() });
  } }, icone('etoile'), h('span'));
  const souvenir = h('p.note', { hidden: true });

  const nomValeur = v => valeurFrancaise(v.nom) ?? v.nom;
  const compatibles = (ignorer = -1) => a.modeles.filter(m => choisis.every((v, i) => i === ignorer || !v || m.valeurs[i] === v));
  const complet = () => choisis.every(Boolean);
  const modele = () => (complet() ? compatibles()[0] ?? null : null);
  /** Ce qui est noté dans la wishlist : la taille est facultative. */
  function choix() {
    const valeurs = a.axes.map((axe, i) => axe.valeurs.find(v => v.id === choisis[i])).filter(Boolean);
    return {
      prix: modele()?.prix ?? a.prix ?? null, choix: valeurs.length ? [...choisis] : undefined,
      variante: valeurs.map(nomValeur).join(' / ') || undefined, varianteOriginale: valeurs.map(v => v.nom).join(' / ') || undefined,
    };
  }

  const axes = a.axes.map((axe, i) => {
    const choisi = h('span');
    const boutons = axe.valeurs.map(v => h('button.valeur', {
      type: 'button', title: v.nom,
      onclick: () => {
        choisis[i] = choisis[i] === v.id ? null : v.id;
        if (choisis[i] && v.image) montrerPhoto(v.image);
        dessiner();
        // L'article est déjà dans la wishlist : ton choix y est noté tout de suite.
        const envie = envieDe(a);
        if (envie && !envie.achete) changerEnvie(envie, choix()).then(() => { if (complet()) annoncer(`Noté dans ta wishlist : ${choix().variante}`); });
      },
    }, v.image && photo(vignette(v.image, 200), { secours: v.image }), nomValeur(v)));
    return {
      el: h('fieldset', null, h('legend', null, nomAxe(axe), choisi), h('div.valeurs', null, boutons)),
      dessiner() {
        const possibles = compatibles(i);
        const actuel = axe.valeurs.find(v => v.id === choisis[i]);
        choisi.textContent = actuel ? ` : ${nomValeur(actuel)}` : '';
        axe.valeurs.forEach((v, n) => {
          const restant = possibles.filter(x => x.valeurs[i] === v.id).reduce((s, x) => s + (x.stock ?? 1), 0);
          boutons[n].setAttribute('aria-pressed', String(choisis[i] === v.id));
          boutons[n].classList.toggle('epuise', restant === 0);
        });
      },
    };
  });

  function dessiner() {
    const m = modele();
    const montants = (m ? [m] : compatibles()).map(x => x.prix).filter(p => p !== null);
    const [bas, haut] = montants.length ? [Math.min(...montants), Math.max(...montants)] : [a.prix, a.prixMax ?? a.prix];
    const ecrire = f => (bas === haut ? f(bas) : `${f(bas)} – ${f(haut)}`);
    const connu = bas !== null && bas !== undefined;
    prixEuros.textContent = connu ? ecrire(p => ecrirePrix(p, { approximatif: a.partiel })) : 'Prix non affiché par le vendeur';
    prixEuros.className = connu ? '' : 'sans-prix';
    prixYuans.textContent = connu && etat.taux ? ecrire(ecrireYuans) : '';
    const manque = a.axes.filter((_, i) => !choisis[i]).map(x => nomAxe(x).toLowerCase());
    dispo.textContent = !m ? (manque.length && manque.length < a.axes.length ? `Il reste à choisir : ${manque.join(', ')}` : '')
      : m.stock === 0 ? 'Épuisé dans cette version' : m.stock !== null && m.stock <= 5 ? `Plus que ${m.stock} en stock` : 'En stock';
    dispo.classList.toggle('epuise', m?.stock === 0);
    for (const axe of axes) axe.dessiner();
  }

  function dessinerSouhait() {
    const envie = envieDe(a);
    const dedans = !!envie && !envie.achete;
    souhait.setAttribute('aria-pressed', dedans);
    souhait.lastChild.textContent = dedans ? 'Dans ma wishlist' : 'Ajouter à ma wishlist';
    souvenir.hidden = !envie?.achete;
    if (envie?.achete) souvenir.textContent = `Tu l'as déjà acheté le ${new Date(envie.achete).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.`;
  }
  observer(r => { if (r === 'liste') dessinerSouhait(); }, ctx.signal);

  dessiner();
  dessinerSouhait();
  // Le prix de ta taille a pu changer depuis que tu l'as notée.
  const notee = envieDe(a);
  const actuel = modele()?.prix;
  if (notee && !notee.achete && actuel && actuel !== notee.prix) changerEnvie(notee, { prix: actuel });
  const { nature, direct } = chezKakobuy(a, etat.kakobuy);
  return [
    h('section.achat', { 'aria-label': 'Prix' },
      h('p.grand-prix', null, prixEuros, prixYuans),
      boutonKakobuy(a, 'a.kako', direct ? 'Ouvrir dans Kakobuy' : 'Copier et ouvrir Kakobuy', icone('externe')),
      !direct && h('p.note', null, nature === 'lien'
        ? `Ce bouton copie le lien. Dans Kakobuy, ${commentColler()}.`
        : `Taobao cache le lien de cet article, donc ce bouton copie son nom chinois. Dans Kakobuy, ${commentColler()}. Compare bien les photos avant d'acheter.`),
      h('div.envie-coeur', null, souhait, boutonFavori(a, boutique)),
      souvenir),
    axes.length > 0 && h('section.axes', { 'aria-label': 'Options' }, axes.map(x => x.el), dispo),
  ];
}

/** Quand la fiche ne se laisse pas lire, ce qu'on savait déjà de l'article : sa photo, son nom et son prix. */
function dejaConnu(plateforme, id, apercu) {
  const { vus, favoris, liste } = etat.perso;
  const a = apercu ?? [liste, favoris, vus].flatMap(r => Object.values(r)).find(x => x.plateforme === plateforme && x.id === id);
  return a && { ...a, images: a.image ? [a.image] : [], axes: [], modeles: [], partiel: true };
}

/** Le vendeur, au-dessus de l'article : il mène à sa boutique. */
function chezQui(boutique) {
  const surnom = etat.perso.boutiques[`${boutique.plateforme}:${boutique.id}`]?.surnom;
  const nom = nomDe({ ...boutique, surnom });
  const contenu = [avatar(boutique), h('span', null, h('strong', { lang: langue(nom) }, nom), h('span.infos', null, [surnom && boutique.nom, PLATEFORMES[boutique.plateforme]].filter(Boolean).join(' · ')))];
  return boutique.id
    ? h('a.qui.chez', { href: lienBoutique(boutique), title: 'Voir toute la boutique' }, contenu, icone('suivant'))
    : h('p.qui.chez', null, contenu);
}

// ---------------------------------------------------------------- Description et autres articles

function descriptionVendeur(ctx, a) {
  const zone = h('div.description');
  const section = h('section', null, h('h2', null, 'Photos et infos du vendeur'), zone);
  const charger = async () => {
    zone.replaceChildren(h('p.attente', null, 'Je charge la description…'));
    try {
      const { blocs } = await lire(`/api/article/${a.plateforme}/${encodeURIComponent(a.id)}/description`, ctx.signal);
      const chinois = blocs.filter(b => b.texte && /[\u4e00-\u9fff]/.test(b.texte));
      const paragraphes = new Map();
      const contenu = blocs.map(b => {
        if (b.image) return photo(b.image);
        const p = h('p', null, b.texte);
        paragraphes.set(b, p);
        return p;
      });
      const bouton = chinois.length > 0 && h('button', {
        type: 'button',
        onclick: () => {
          bouton.remove();
          for (const b of chinois.slice(0, 40)) traduire(b.texte, fr => { paragraphes.get(b).textContent = fr; });
        },
      }, 'Traduire le texte');
      zone.replaceChildren(...[bouton, ...contenu].filter(Boolean));
      if (!blocs.length) section.remove();
    } catch (e) {
      if (e.name !== 'AbortError') zone.replaceChildren(h('p.note', null, "La description n'a pas pu être chargée. "), h('button', { type: 'button', onclick: charger }, 'Réessayer'));
    }
  };
  const guetteur = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { guetteur.disconnect(); charger(); }
  }, { rootMargin: '600px' });
  guetteur.observe(section);
  ctx.signal.addEventListener('abort', () => guetteur.disconnect());
  return section;
}

function autresArticles(a, boutique) {
  const b = boutique?.id && boutiqueEnMemoire(boutique.plateforme, boutique.id);
  const autres = [...(b?.articles.values() ?? [])].filter(x => x.id !== a.id && x.empreinte !== a.empreinte && x.stock !== 0);
  if (!autres.length) return null;
  const memeType = x => typeDe(x) === typeDe(a);
  const choisis = autres.sort((x, y) => memeType(y) - memeType(x)).slice(0, 12);
  const { piste, fleches } = rangee(choisis.map(x => creerCarte(x, { boutique })));
  return h('section.rayon', null, h('div.rayon-tete', null, h('h2', null, `Aussi chez ${boutique.nom}`), fleches, h('a.bouton', { href: lienBoutique(boutique) }, 'Tout voir')), piste);
}

// ---------------------------------------------------------------- Page

export function article(ctx) {
  const { plateforme, id } = ctx.params;
  const idBoutique = ctx.query.get('b');
  const empreinte = ctx.query.get('e');
  const apercu = articleEnMemoire(plateforme, id);
  const zone = h('div.page');

  function afficher(a) {
    const boutique = a.boutique?.id ? a.boutique : apercu?.boutique ?? a.boutique;
    ctx.lueur([a.images[0] ?? a.image]);
    const titre = h('h1', null, titreComplet(a));
    ctx.titre(titre.textContent);
    traduireTitre(a, () => { titre.textContent = titreComplet(a); ctx.titre(titre.textContent); });
    const original = a.titre.zh || a.titre.en;
    const origine = lienOrigine('article', a.plateforme, a.id);
    const photos = galerie(a.images);
    zone.replaceChildren(...[
      h('div.fiche', null,
        photos.el,
        h('div.fiche-infos', null,
          boutique && chezQui(boutique),
          h('div', null, titre,
            original && h('p.titre-original', null, h('span', { lang: a.titre.zh ? 'zh-Hans' : 'en' }, original), h('button', { type: 'button', 'aria-label': 'Copier le titre original', onclick: () => copier(original, 'Titre original copié') }, icone('copier')))),
          a.indisponible && h('p.note.alerte', null, a.indisponible === 'supprime' ? 'Le vendeur a supprimé cet article.' : "Le vendeur a retiré cet article de la vente pour l'instant."),
          comptoir(ctx, a, boutique, photos.montrer),
          a.partiel && h('div.partiel', { role: 'status' },
            h('p', null, `Il manque les tailles et les autres photos : le service qui lit les fiches ${PLATEFORMES[a.plateforme]} est en panne en ce moment. Ça ne vient pas de toi, et Kakobuy marche quand même.`),
            h('button', { type: 'button', onclick: charger }, icone('rafraichir'), 'Réessayer')),
          origine && h('div.actions', null,
            h('button', { type: 'button', onclick: () => copier(origine, "Lien de l'article copié") }, icone('copier'), 'Copier le lien'),
            lienExterne('a.bouton', origine, icone('externe'), `Voir sur ${PLATEFORMES[a.plateforme]}`)))),
      !a.partiel && descriptionVendeur(ctx, a),
      autresArticles(a, boutique),
    ].filter(Boolean));
    const garde = etat.perso.favoris[cleArticle(a)];
    if (garde && garde.prix !== a.prix && a.prix && !a.partiel) modifier('favoris', cleArticle(a), { ...garde, prix: a.prix });
    modifier('vus', cleArticle(a), resumer(a, boutique));
  }

  async function charger() {
    zone.replaceChildren(h('div.fiche', null,
      h('div.galerie', null, h('div.cadre', null, h('div.photo-principale', null, photo(vignette(apercu?.image, 200), { paresseux: false, secours: apercu?.image }))), h('div.miniatures')),
      h('div.fiche-infos', null,
        apercu ? h('h1', null, titreComplet(apercu)) : h('span.barre-vide'),
        h('p.attente', { role: 'status' }, "Je charge l'article…"))));
    try {
      const p = new URLSearchParams(Object.entries({ b: idBoutique, e: empreinte }).filter(([, v]) => v));
      const a = await lire(`/api/article/${plateforme}/${encodeURIComponent(id)}?${p}`, ctx.signal);
      afficher({ ...a, empreinte: empreinte ?? apercu?.empreinte ?? undefined, image: a.images[0] ?? apercu?.image });
    } catch (e) {
      if (e.name === 'AbortError') return;
      const connu = !['introuvable', 'arret'].includes(e.genre) && dejaConnu(plateforme, id, apercu);
      if (connu) return void afficher(connu);
      const boutique = apercu?.boutique ?? (idBoutique ? { plateforme, id: idBoutique } : null);
      const origine = lienOrigine('article', plateforme, id);
      zone.replaceChildren(panneau({
        seul: true, titre: titreErreur(e, 'Article introuvable', "L'article ne répond pas"),
        texte: e.message, alerte: e.genre !== 'introuvable',
        actions: [
          e.genre !== 'introuvable' && h('button.principal', { type: 'button', onclick: charger }, 'Réessayer'),
          boutique && h('a.bouton', { href: lienBoutique(boutique) }, 'Voir la boutique'),
          origine && lienExterne('a.bouton', origine, icone('externe'), `Essayer sur ${PLATEFORMES[plateforme]}`),
        ].filter(Boolean),
      }));
    }
  }

  ctx.titre(apercu ? titreComplet(apercu) : 'Article');
  ctx.lueur([apercu?.image]);
  charger();
  return zone;
}
