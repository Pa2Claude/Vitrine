/** Point de départ : la barre de recherche, les pages et le retour en arrière. */
import { annoncer, h, photo } from './dom.js';
import { envoyer } from './api.js';
import { charger, envies, etat, observer, recents } from './etat.js';
import { vignette } from './images.js';
import { analyser } from './liens.js';
import { accueil } from './pages/accueil.js';
import { article } from './pages/article.js';
import { boutique } from './pages/boutique.js';
import { capture, nouvelleCapture } from './pages/capture.js';
import { chercher } from './pages/chercher.js';
import { favoris } from './pages/favoris.js';
import { panneau } from './pages/panneau.js';
import { reglages } from './pages/reglages.js';
import { wishlist } from './pages/wishlist.js';

const PAGES = [
  { nom: 'accueil', motif: /^\/$/, afficher: accueil },
  { nom: 'chercher', motif: /^\/chercher$/, afficher: chercher },
  { nom: 'capture', motif: /^\/capture$/, afficher: capture },
  { nom: 'boutique', motif: /^\/boutique\/(?<plateforme>weidian|taobao)\/(?<id>\d+)$/, afficher: boutique },
  { nom: 'article', motif: /^\/article\/(?<plateforme>weidian|taobao|1688)\/(?<id>[^/]+)$/, afficher: article },
  { nom: 'favoris', motif: /^\/favoris$/, afficher: favoris },
  { nom: 'wishlist', motif: /^\/wishlist$/, afficher: wishlist },
  { nom: 'liste', motif: /^\/liste$/, afficher: ctx => void ctx.remplacer('/wishlist') }, // son ancienne adresse
  { nom: 'reglages', motif: /^\/reglages$/, afficher: reglages },
];

const contenu = document.getElementById('contenu');
const champ = document.getElementById('q');

// ---------------------------------------------------------------- Navigation

history.scrollRestoration = 'manual';
const souvenirs = new Map(); // étape de l'historique → { y, … } pour revenir exactement où tu étais
let actuelle = null;

const lueur = document.querySelector('.lueur');
let eclairage = '';
/** La lumière en haut de la page vient de ses photos, côte à côte, agrandies et très floues. */
function eclairer(images) {
  if (images.join() === eclairage) return;
  eclairage = images.join();
  lueur.replaceChildren(h('div', null, images.map(i => photo(vignette(i), { paresseux: false, secours: i }))));
}

const nouvelleEtape = () => ({ etape: crypto.getRandomValues(new Uint32Array(2)).join('-') });

function afficher({ retour = false, premier = false } = {}) {
  if (actuelle) {
    souvenirs.set(actuelle.etape, { y: scrollY, ...actuelle.ctx.retenir?.() });
    actuelle.controle.abort();
  }
  if (!history.state?.etape) history.replaceState(nouvelleEtape(), '');
  const { etape } = history.state;
  const url = new URL(location.href);
  const page = PAGES.find(p => p.motif.test(url.pathname));
  const controle = new AbortController();
  const ctx = {
    params: { ...url.pathname.match(page?.motif ?? /^/).groups },
    query: url.searchParams,
    signal: controle.signal,
    souvenir: retour ? souvenirs.get(etape) ?? null : null,
    // Une réponse peut arriver après ton départ : une page quittée ne change plus rien.
    titre: t => { if (!controle.signal.aborted) document.title = t === 'Vitrine' ? t : `${t} · Vitrine`; },
    /** Les photos qui éclairent la page. Sans photo, la page reste neutre. */
    lueur: images => {
      if (controle.signal.aborted) return;
      photosDePage = images.filter(Boolean).slice(0, 5);
      if (prete) eclairer(photosDePage);
    },
    remplacer: vers => {
      if (controle.signal.aborted) return;
      history.replaceState(history.state, '', vers);
      afficher();
    },
  };
  if (ctx.params.id) ctx.params.id = decodeURIComponent(ctx.params.id);
  actuelle = { etape, ctx, controle };
  let photosDePage = [], prete = false;

  const el = page ? page.afficher(ctx) : panneau({ seul: true, titre: "Cette page n'existe pas", texte: "L'adresse est peut-être incomplète.", actions: [h('a.bouton', { href: '/' }, "Retour à l'accueil")] });
  if (!el) return; // la page a renvoyé vers une autre
  document.body.dataset.page = page?.nom ?? 'inconnue';
  contenu.replaceChildren(el);
  prete = true;
  eclairer(photosDePage);
  champ.value = page?.nom === 'chercher' ? url.searchParams.get('q') ?? '' : '';
  for (const a of document.querySelectorAll('.menu a')) {
    if (a.pathname === url.pathname) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  scrollTo(0, ctx.souvenir?.y ?? 0);
  if (!premier) contenu.focus({ preventScroll: true });
}

function aller(vers) {
  if (vers === location.pathname + location.search) return afficher();
  history.pushState(nouvelleEtape(), '', vers);
  afficher();
}

addEventListener('popstate', () => afficher({ retour: true }));

document.addEventListener('click', e => {
  for (const menu of document.querySelectorAll('.plus[open]')) if (!menu.querySelector('summary').contains(e.target)) menu.open = false;
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const href = a.getAttribute('href');
  if (href.startsWith('#')) {
    e.preventDefault();
    document.querySelector(href)?.focus();
  } else if (href.startsWith('/') && !a.target && !a.hasAttribute('download')) {
    e.preventDefault();
    aller(href);
  }
});

// ---------------------------------------------------------------- Barre de recherche

function ouvrir(saisie) {
  const texte = saisie.trim();
  if (!texte) return champ.focus();
  champ.blur(); // referme le clavier du téléphone
  aller('/chercher?q=' + encodeURIComponent(texte));
}

/** Vrai si le texte contient un lien : inutile alors d'attendre un clic sur « Ouvrir ». */
const estUnLien = texte => !['nom', 'nombre', 'vide'].includes(analyser(texte).type);

document.querySelector('.recherche').addEventListener('submit', e => {
  e.preventDefault();
  ouvrir(champ.value);
});
champ.addEventListener('paste', () => setTimeout(() => { if (estUnLien(champ.value)) ouvrir(champ.value); }));

// ---------------------------------------------------------------- Capture d'écran

const choixImage = document.getElementById('image');

function ouvrirCapture(fichier) {
  nouvelleCapture(fichier);
  aller('/capture');
}
choixImage.addEventListener('change', () => {
  const [fichier] = choixImage.files;
  if (fichier) ouvrirCapture(fichier);
  choixImage.value = ''; // la même image peut être choisie deux fois
});
// Tous les boutons « capture » du site ouvrent le même choix d'image.
document.addEventListener('click', e => {
  if (!e.target.closest?.('[data-capture]')) return;
  choixImage.click();
  envoyer('/api/lecteur', {}).catch(() => {}); // le PC se prépare à lire pendant que tu choisis
});

const imageDans = transfert => [...transfert?.files ?? []].find(f => f.type.startsWith('image/'));

// ---------------------------------------------------------------- Coller et glisser

/** Le texte copié, ou l'image si tu viens de faire une capture (Windows + Maj + S). */
async function lirePressePapiers() {
  const [element] = await navigator.clipboard.read?.().catch(() => []) ?? [];
  const typeImage = element?.types.find(t => t.startsWith('image/'));
  if (!typeImage) return { texte: await navigator.clipboard.readText() };
  const texte = element.types.includes('text/plain') ? await (await element.getType('text/plain')).text() : '';
  return texte.trim() ? { texte } : { image: await element.getType(typeImage) };
}

const coller = document.getElementById('coller');
if (navigator.clipboard?.readText) {
  coller.hidden = false;
  coller.addEventListener('click', async () => {
    try {
      const { image, texte } = await lirePressePapiers();
      if (image) return ouvrirCapture(image);
      if (!texte.trim()) return annoncer("Tu n'as encore rien copié.");
      champ.value = texte.trim().slice(0, 4000);
      ouvrir(champ.value);
    } catch {
      annoncer('Ton navigateur a refusé. Clique dans le champ puis fais Ctrl + V.');
      champ.focus();
    }
  });
}

const enTrainDecrire = e => e.target.closest?.('input, textarea, select, dialog');
document.addEventListener('paste', e => {
  const texte = e.clipboardData?.getData('text') ?? '';
  const image = imageDans(e.clipboardData);
  if (image && !texte.trim()) {
    e.preventDefault();
    return ouvrirCapture(image);
  }
  if (!enTrainDecrire(e) && texte.trim()) ouvrir(texte);
});
document.addEventListener('keydown', e => {
  if (e.key === '/' && !e.ctrlKey && !e.altKey && !e.metaKey && !enTrainDecrire(e)) {
    e.preventDefault();
    champ.focus();
  }
});
// Un lien ou une image peut aussi être glissé depuis une autre fenêtre.
let glisseInterne = false;
document.addEventListener('dragstart', () => { glisseInterne = true; });
document.addEventListener('dragend', () => { glisseInterne = false; });
document.addEventListener('dragover', e => { if (!glisseInterne && !enTrainDecrire(e)) e.preventDefault(); });
document.addEventListener('drop', e => {
  if (glisseInterne || enTrainDecrire(e)) return;
  e.preventDefault();
  const texte = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  if (texte.trim()) return ouvrir(texte);
  const image = imageDans(e.dataTransfer);
  if (image) ouvrirCapture(image);
});

// ---------------------------------------------------------------- Compteur et suggestions

function mettreAJour() {
  const n = envies().length;
  const pastille = document.getElementById('compte-wishlist');
  pastille.textContent = n;
  pastille.hidden = !n;
  const noms = new Set(recents('boutiques').flatMap(b => [b.surnom, b.nom]).filter(Boolean));
  document.getElementById('vendeurs-connus').replaceChildren(...[...noms].map(nom => h('option', { value: nom })));
}
observer(mettreAJour);

/** Le site vient de changer, mais c'est encore l'ancien programme qui tourne dans la fenêtre noire. */
const prevenirMiseAJour = () => document.querySelector('.barre').after(h('p.mise-a-jour', { role: 'status' },
  h('strong', null, 'Vitrine a été mis à jour.'), ` ${etat.local ? 'F' : 'Sur le PC, f'}erme sa fenêtre noire, puis double-clique sur l’icône « Vitrine ».`));

charger().then(() => {
  if (!etat.version) prevenirMiseAJour();
  afficher({ retour: true, premier: true });
}).catch(e => {
  contenu.replaceChildren(panneau({ seul: true, titre: "Vitrine n'a pas pu démarrer", texte: e.message, alerte: true, actions: [h('button.principal', { type: 'button', onclick: () => location.reload() }, 'Réessayer')] }));
});
