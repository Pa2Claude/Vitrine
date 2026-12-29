/** Une capture d'écran : le site y trouve le nom du vendeur, l'écrit en vrai texte et cherche sa boutique. */
import { lireCapture, preparer } from '../capture.js';
import { copier, h, icone, tactile } from '../dom.js';
import { langue } from '../avatar.js';
import { aucunDEux, carteVendeur, chercherVendeur, manques, nomsProches, placeVendeur, trier } from '../vendeurs.js';
import { panneau } from './panneau.js';

let derniere = null; // { fichier, toile, lecture, choisi, aToucher } : gardée pour quand tu reviens en arrière

/** Une nouvelle image vient d'être choisie, collée ou glissée. */
export function nouvelleCapture(fichier) {
  derniere = { fichier, toile: null, lecture: null, choisi: null, aToucher: false };
}

const boutonImage = (balise, texte) => h(balise, { type: 'button', 'data-capture': '' }, icone('capture'), texte);

const modeDEmploi = () => panneau({
  seul: true,
  titre: "Mets une capture d'écran",
  texte: [
    "Quand le nom d'un vendeur est en chinois, fais une capture de l'écran où on le voit (TikTok, Taobao, Weidian, un message…). Le site trouve le nom tout seul, l'écrit et cherche sa boutique.",
    tactile() ? "Astuce : garde aussi quelques articles du vendeur sur l'image, ils aident à le retrouver." : "Sur PC : fais Windows + Maj + S, choisis la zone, puis Ctrl + V sur cette page. Garde aussi quelques articles du vendeur sur l'image, ils aident à le retrouver.",
    "L'image reste sur ton PC.",
  ],
  actions: [boutonImage('button.principal', 'Choisir une image')],
});

/** Le nom tel qu'il est écrit sur l'image, pour comparer d'un coup d'œil. */
function decoupe(toile, { x, y, l, h: haut }) {
  const marge = haut * 0.25;
  const gauche = Math.max(0, x - marge), dessus = Math.max(0, y - marge);
  const large = Math.min(toile.width - gauche, l + 2 * marge), hauteur = Math.min(toile.height - dessus, haut + 2 * marge);
  const extrait = h('canvas.capture-extrait', { role: 'img', 'aria-label': "Le nom tel qu'il est sur l'image" });
  const nettete = Math.max(1, Math.min(3, 120 / hauteur));
  extrait.width = Math.max(1, Math.round(large * nettete));
  extrait.height = Math.max(1, Math.round(hauteur * nettete));
  extrait.getContext('2d').drawImage(toile, gauche, dessus, large, hauteur, 0, 0, extrait.width, extrait.height);
  return extrait;
}

/** Sa boutique, ou à défaut les vendeurs au nom proche. */
function resultats(r, relancer) {
  const { exactes, proches } = trier(r.boutiques);
  const trouve = exactes.length > 0;
  return [
    r.erreur && panneau({ titre: "La recherche n'a pas marché", texte: r.erreur.message, alerte: true }),
    trouve && h('section', null, h('h2', null, exactes.length > 1 ? 'Ses boutiques' : 'Sa boutique'), h('div.vendeurs', null, exactes.map(carteVendeur))),
    !r.fini && !trouve && h('section', null, h('p.attente', { role: 'status' }, 'Je cherche sa boutique chez Weidian et Taobao…'), placeVendeur()),
    r.fini && !trouve && nomsProches(proches),
    !trouve && manques(r, relancer),
    r.fini && !r.erreur && !trouve && panneau({
      titre: proches.length ? aucunDEux(proches) : "Je n'ai pas trouvé sa boutique",
      texte: "Le nom est copiable, mais certains vendeurs ne sortent pas dans la recherche. Essaie avec une capture où on voit ses articles et leurs titres, ou colle le lien d'un de ses articles.",
      actions: [boutonImage('button', 'Essayer une autre capture')],
    }),
  ].flat().filter(Boolean);
}

export function capture(ctx) {
  ctx.titre('Capture');
  if (!derniere) return h('div.page', null, modeDEmploi());

  const moi = derniere;
  const infos = h('div.capture-infos');
  const cadre = h('div.capture-cadre');
  const legende = h('div');
  const autre = boutonImage('button', 'Autre capture');
  const cote = h('div.capture-cote', { hidden: true }, legende, cadre, autre);
  const el = h('div.page.capture', null, infos, cote);
  const actif = () => !ctx.signal.aborted && derniere === moi;
  let recherche = null; // arrête la recherche précédente quand tu touches un autre nom

  /** Écrit le nom choisi et cherche sa boutique. */
  function montrerNom() {
    const { toile, lecture, choisi } = moi;
    recherche?.abort();
    recherche = new AbortController();
    ctx.signal.addEventListener('abort', () => recherche.abort(), { once: true });
    for (const z of cadre.querySelectorAll('.zone')) z.setAttribute('aria-pressed', z.choix === (choisi?.place ?? choisi));
    if (!choisi) {
      infos.replaceChildren(panneau({
        seul: true,
        titre: lecture.choix.length ? "Je n'ai pas reconnu le nom tout seul" : 'Je ne vois aucun nom sur cette image',
        texte: lecture.choix.length ? "Touche-le sur l'image : je l'écris et je cherche sa boutique." : 'Essaie avec une capture plus nette, où le nom du vendeur est bien visible.',
        actions: lecture.choix.length ? [] : [boutonImage('button.principal', 'Choisir une autre image')],
      }));
      return;
    }
    const zone = h('div.capture-resultats');
    const cadreNom = h('div.capture-nom');
    const preuve = () => h('div.capture-preuve', null, decoupe(toile, choisi.zone), h('p', null, choisi.corrige ? 'Corrigé par toi' : choisi.sur ? 'Lu ici sur ton image' : "Je ne suis pas certain que ce soit lui : compare avec l'image."));
    const corriger = h('button', { type: 'button', onclick: () => {
      cadreNom.replaceChildren(formulaire(choisi, preuve(), affiche));
      const champ = cadreNom.querySelector('input');
      champ.focus();
      champ.setSelectionRange(champ.value.length, champ.value.length);
    } }, icone('crayon'), 'Corriger');
    const affiche = retour => {
      cadreNom.replaceChildren(
        h('h1', { lang: langue(choisi.nom) }, choisi.nom),
        preuve(),
        h('div.actions', null, h('button.principal', { type: 'button', onclick: () => copier(choisi.nom, 'Nom copié') }, icone('copier'), 'Copier le nom'), corriger));
      if (retour) corriger.focus();
    };
    affiche();
    infos.replaceChildren(cadreNom, zone);
    const { signal } = recherche;
    const lancer = refaire => chercherVendeur(choisi.nom, { titres: lecture.titres, coupe: choisi.coupe, refaire }, r => { if (actif()) zone.replaceChildren(...resultats(r, () => lancer(true))); }, signal);
    lancer(false);
  }

  /** Un caractère mal lu ou en trop : on le change, et la recherche repart. */
  function formulaire(choisi, preuve, annuler) {
    const champ = h('input', { type: 'text', value: choisi.nom, maxlength: 60, required: true, autocomplete: 'off', spellcheck: 'false', lang: 'zh', 'aria-label': 'Le nom du vendeur' });
    return h('form.capture-corriger', {
      onsubmit: e => {
        e.preventDefault();
        const nom = champ.value.trim();
        if (!nom) return;
        if (nom !== choisi.nom) moi.choisi = { ...choisi, nom, coupe: false, corrige: true, place: choisi.place ?? choisi };
        montrerNom();
      },
      onkeydown: e => { if (e.key === 'Escape') { e.preventDefault(); annuler(true); } },
    },
    champ, preuve,
    h('p', null, 'Efface le caractère en trop ou remplace celui qui est faux.'),
    h('div.actions', null, h('button.principal', { type: 'submit' }, icone('loupe'), 'Chercher ce nom'), h('button', { type: 'button', onclick: () => annuler(true) }, 'Annuler')));
  }

  /** L'image n'entoure que le nom. Les autres textes ne deviennent des boutons que si ce n'est pas le bon. */
  function laisserToucher() {
    const { lecture, aToucher } = moi;
    cadre.classList.toggle('a-toucher', aToucher);
    legende.hidden = !lecture?.nom;
    legende.replaceChildren(aToucher ? h('p.infos', null, "Touche le bon nom sur l'image.") : h('button', {
      type: 'button',
      onclick: () => {
        moi.aToucher = true;
        laisserToucher();
        cadre.querySelector(".zone[aria-pressed='true']")?.focus({ preventScroll: true });
      },
    }, "Ce n'est pas le bon nom ?"));
  }

  function montrerImage() {
    const { toile, lecture } = moi;
    toile.setAttribute('role', 'img');
    toile.setAttribute('aria-label', 'Ta capture');
    const pourcent = (v, total) => `${(100 * v / total).toFixed(2)}%`;
    const zones = (lecture?.choix ?? []).map(c => {
      const { x, y, l, h: haut } = c.zone;
      const b = h('button.zone', {
        type: 'button', 'aria-label': `Prendre « ${c.nom} »`, 'aria-pressed': 'false',
        style: { left: pourcent(x, toile.width), top: pourcent(y, toile.height), width: pourcent(l, toile.width), height: pourcent(haut, toile.height) },
        onclick: () => {
          moi.choisi = c;
          montrerNom();
          infos.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        },
      });
      b.choix = c;
      return b;
    });
    cadre.replaceChildren(toile, ...zones);
    laisserToucher();
    autre.hidden = lecture?.choix.length === 0; // le message d'à côté le propose déjà
    cote.hidden = false;
  }

  async function lire() {
    infos.replaceChildren(h('h1', null, 'Je lis ta capture…'), h('p.attente', { role: 'status' }, 'Quelques secondes, le temps de trouver le nom.'));
    try {
      moi.toile ??= await preparer(moi.fichier);
      if (!actif()) return;
      montrerImage();
      const lecture = await lireCapture(moi.toile, ctx.signal);
      moi.lecture = lecture;
      moi.choisi = lecture.nom ? lecture.choix.find(c => c.principal) : null;
      moi.aToucher = !lecture.nom;
      if (!actif()) return;
      montrerImage();
      montrerNom();
    } catch (e) {
      if (e.name === 'AbortError' || !actif()) return;
      infos.replaceChildren(panneau({ seul: true, titre: "Je n'ai pas pu lire cette image", texte: e.message, alerte: true, actions: [boutonImage('button.principal', 'Choisir une autre image')] }));
    }
  }

  if (moi.lecture) {
    montrerImage();
    montrerNom();
  } else lire();
  return el;
}
