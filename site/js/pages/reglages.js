/** Réglages : apparence, prix, icône, téléphones, autres PC et données. */
import { envoyer, lire } from '../api.js';
import { annoncer, copier, h, ilYA, lienExterne, pluriel } from '../dom.js';
import { ecrireEuros, enEuros, etat, modifier, observer, reglage, reprendre, revenir, vider } from '../etat.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Dessine un QR code à partir de ses lignes de 0 et de 1. */
function dessinerQr(lignes) {
  const marge = 4;
  const cote = lignes.length + marge * 2;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${cote} ${cote}`);
  svg.setAttribute('class', 'qr');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', "QR code à scanner avec l'iPhone");
  const chemin = document.createElementNS(SVG, 'path');
  chemin.setAttribute('d', lignes.flatMap((l, y) => [...l].map((c, x) => (c === '1' ? `M${x + marge} ${y + marge}h1v1h-1z` : ''))).join(''));
  svg.append(chemin);
  return svg;
}

const section = (titre, ...contenu) => h('section.reglage', null, h('h2', null, titre), contenu);

const THEMES = [['auto', 'Auto'], ['clair', 'Clair'], ['sombre', 'Sombre']];
const ACCENTS = [['corail', 'Corail'], ['bleu', 'Bleu'], ['violet', 'Violet'], ['vert', 'Vert'], ['orange', 'Orange']];

/** L'apparence change tout de suite. Chaque appareil garde la sienne. */
function sectionApparence() {
  const bouton = (quoi, id) => {
    const el = h('input', { type: 'radio', name: quoi, value: id, onchange: () => apparence.choisir(quoi, id) });
    el.checked = id === apparence.lire(quoi);
    return el;
  };
  return section('Apparence',
    h('div.segments', { role: 'radiogroup', 'aria-label': 'Clair ou sombre' }, THEMES.map(([id, nom]) => h('label', null, bouton('theme', id), h('span', null, nom)))),
    h('p.note', null, 'Auto : clair ou sombre, comme ton appareil.'),
    h('div.pastilles', { role: 'radiogroup', 'aria-label': 'Couleur' }, ACCENTS.map(([id, nom]) => h('label', null, bouton('accent', id), h('span', { 'data-accent': id, 'aria-hidden': 'true' }), nom))),
    h('p.note', null, 'La couleur sert aux cœurs, aux baisses de prix et aux nouveautés.'));
}

function sectionPrix() {
  const marge = h('input', { id: 'r-marge', type: 'number', min: 0, max: 20, step: 0.5, inputmode: 'decimal' });
  marge.value = reglage('marge');
  const exemple = h('p.note');
  const dessiner = () => {
    exemple.textContent = etat.taux
      ? `Taux du ${new Date(etat.taux.date).toLocaleDateString('fr-FR')} : 100 ¥ = ${ecrireEuros(enEuros(100))}${reglage('marge') ? ' avec ta marge' : ''}.`
      : "Le taux de change n'a pas pu être lu.";
  };
  marge.addEventListener('change', () => {
    const v = Math.min(20, Math.max(0, Number(marge.value) || 0));
    marge.value = v;
    modifier('reglages', 'marge', v).then(dessiner);
    dessiner();
  });
  dessiner();
  return section('Prix en euros', h('label', { for: 'r-marge' }, 'Marge de change en %'), marge,
    h('p.note', null, 'Au moment de payer, le change coûte souvent un peu plus cher que le taux officiel. Mets par exemple 3 pour voir des prix plus proches de ce que tu paieras.'), exemple);
}

function sectionIcone() {
  const bouton = h('button', {
    type: 'button',
    onclick: async () => {
      bouton.disabled = true;
      try { await envoyer('/api/raccourci', {}); annoncer("C'est fait : l'icône Vitrine est sur ton Bureau."); } catch (e) { probleme.textContent = e.message; probleme.hidden = false; }
      bouton.disabled = false;
    },
  }, "Mettre l'icône sur le Bureau");
  const probleme = h('p.note.alerte', { hidden: true, role: 'status' });
  return section('Ouvrir Vitrine plus vite', h('p', null, 'Mets une icône sur le Bureau de ce PC. Un double-clic dessus ouvrira Vitrine.'), bouton, probleme);
}

const venu = t => (t.vu ? `venu ${ilYA(t.vu)}` : 'pas revenu depuis la mise à jour');

function sectionTelephone(ctx) {
  const zone = h('div');
  let montre = null; // ce qui est affiché : on ne redessine que si ça change
  let connus = null;
  const agir = async demande => {
    zone.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try { dessiner(await envoyer('/api/telephone', demande)); } catch (e) { montre = null; annoncer(e.message); charger(); }
  };

  function dessiner(t) {
    const telephones = t.telephones ?? [];
    const signature = JSON.stringify([t.local, t.actif, t.url, t.probleme, telephones.map(x => [x.id, x.nom, venu(x)])]);
    if (signature === montre) return;
    montre = signature;
    const nouveau = connus && telephones.find(x => !connus.has(x.id));
    if (nouveau) annoncer(`C'est bon : ${nouveau.nom} est relié à Vitrine`);
    connus = new Set(telephones.map(x => x.id));

    if (t.local === false) return zone.replaceChildren(h('p', null, 'Tu utilises déjà Vitrine depuis un autre appareil. Ce réglage se change sur le PC.'));
    if (!t.actif) {
      return zone.replaceChildren(...[
        h('p', null, "Tu peux utiliser Vitrine sur ton iPhone quand il est sur le même Wi-Fi que ce PC, et que Vitrine est ouvert sur le PC."),
        t.probleme && h('p.note.alerte', null, `Ça n'a pas marché : ${t.probleme}`),
        h('button.principal', { type: 'button', onclick: () => agir({ actif: true }) }, "Activer l'iPhone"),
        h('p.note', null, "Windows va peut-être demander si Node.js peut accéder au réseau : coche « Réseaux privés », puis « Autoriser »."),
      ].filter(Boolean));
    }
    zone.replaceChildren(...[
      telephones.length > 0 && h('ul.telephones', { 'aria-label': 'Téléphones reliés' }, telephones.map(x => h('li', null,
        h('span', null, h('strong', null, x.nom), h('span.infos', null, venu(x))),
        h('button', { type: 'button', 'aria-label': `Retirer ${x.nom}`, onclick: () => agir({ retirer: x.id }) }, 'Retirer')))),
      telephones.length > 0 && h('h3', null, 'Relier un autre téléphone'),
      h('ol', null,
        h('li', null, "Vérifie que l'iPhone est sur le même Wi-Fi que ce PC."),
        h('li', null, "Ouvre l'appareil photo et vise ce QR code."),
        h('li', null, 'Dans Safari, appuie sur Partager puis « Sur l’écran d’accueil » pour garder Vitrine comme une appli.')),
      dessinerQr(t.qr),
      h('p.note', null, `Ce code change toutes les dix minutes. Chaque téléphone reçoit sa propre clé, que tu peux lui retirer ici. Adresse : ${t.adresse}`),
      h('div.actions', null, h('button', { type: 'button', onclick: () => agir({ actif: false }) }, "Couper l'accès à tous")),
    ].filter(Boolean));
  }

  const charger = () => lire('/api/telephone', ctx.signal).then(dessiner).catch(() => {});
  charger();
  // Le code change, et un téléphone peut arriver pendant que tu regardes cette page.
  const suivi = setInterval(() => { if (!document.hidden && zone.querySelector('.qr')) charger(); }, 4000);
  ctx.signal.addEventListener('abort', () => clearInterval(suivi));
  return section('Sur ton iPhone', zone);
}

function sectionRaccourci() {
  // Ce bouton se glisse dans les favoris du navigateur : il envoie la page ouverte vers Vitrine.
  const code = `javascript:void open(${JSON.stringify(`${location.origin}/chercher?q=`)}+encodeURIComponent(location.href))`;
  const lien = document.createElement('a');
  lien.className = 'bouton';
  lien.textContent = 'Ouvrir dans Vitrine';
  lien.setAttribute('href', code);
  lien.addEventListener('click', e => { e.preventDefault(); annoncer('Glisse ce bouton dans ta barre de favoris au lieu de cliquer.'); });
  return section('Bouton pour ton navigateur',
    h('p', null, 'Glisse ce bouton dans la barre de favoris de ton navigateur. Ensuite, sur une page Taobao, Weidian ou Kakobuy, clique dessus : elle s’ouvre dans Vitrine.'),
    h('div.actions', null, lien, h('button', { type: 'button', onclick: () => copier(code, 'Code copié') }, 'Copier son code')));
}

const leJour = instant => new Date(instant).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const lHeure = instant => new Date(instant).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Les copies gardées par le PC, et de quoi revenir à l'une d'elles. */
function choixCopie(ctx) {
  const zone = h('div.copies');
  const texte = c => `${leJour(c.quand)}${c.avantRetour ? ` à ${lHeure(c.quand)}` : ''} · ${[pluriel(c.boutiques, 'vendeur'), pluriel(c.favoris, 'favori'), pluriel(c.liste, 'envie')].join(', ')}`;
  async function remettre(nom, message) {
    try {
      const avant = await revenir(nom);
      annoncer(message, { texte: 'Annuler', faire: () => remettre(avant, 'Tes données sont de nouveau comme avant') });
    } catch (e) { annoncer(e.message); }
  }
  const charger = () => lire('/api/sauvegardes', ctx.signal).then(copies => {
    if (!copies.length) return zone.replaceChildren(h('p.note', null, 'La première copie sera faite à ton prochain ajout.'));
    const choix = h('select', { id: 'r-copie' }, copies.map(c => h('option', { value: c.nom }, texte(c))));
    zone.replaceChildren(
      h('label', { for: 'r-copie' }, 'Revenir en arrière'),
      h('div.actions', null, choix, h('button', { type: 'button', onclick: () => {
        const c = copies[choix.selectedIndex];
        if (confirm(`Remettre tes vendeurs, tes favoris et ta wishlist comme le ${leJour(c.quand)} ? Ce que tu as changé depuis sera retiré.`)) remettre(c.nom, 'Tes données sont revenues en arrière');
      } }, 'Remettre')),
      h('p.note', null, 'Chaque jour, avant ton premier changement, Vitrine garde une copie. Les vingt dernières restent sur ce PC.'));
  }).catch(() => {});
  charger();
  observer(r => { if (r === 'tout') charger(); }, ctx.signal);
  return zone;
}

/** Installer Vitrine ailleurs, y emporter ses données, et savoir de quand date cette version. */
function sectionAutresPc() {
  const { page, date, quand } = etat.miseAJour ?? {};
  if (!page) return null;
  const choix = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Fichier à ajouter' });
  choix.addEventListener('change', async () => {
    const [fichier] = choix.files;
    if (!fichier) return;
    try {
      const donnees = await fichier.text().then(JSON.parse).catch(() => { throw new Error("Ce fichier ne vient pas de Vitrine."); });
      const avant = await reprendre(donnees);
      annoncer('Tes données ont été ajoutées à ce PC', { texte: 'Annuler', faire: () => revenir(avant).catch(e => annoncer(e.message)) });
    } catch (e) { annoncer(e.message); }
    choix.value = '';
  });
  return section('Sur tes autres PC',
    h('p', null, 'Sur l’autre PC, ouvre ', lienExterne('a', `https://${page}`, page), ' et suis les étapes. Ensuite, Vitrine prend tout seul la dernière version quand tu l’ouvres.'),
    h('p', null, 'Tes vendeurs, tes favoris et ta wishlist restent sur chaque PC. Pour les emporter : enregistre tes données ici, copie le fichier sur l’autre PC, puis ajoute-le dans les réglages de là-bas.'),
    h('div.actions', null,
      h('a.bouton', { href: '/api/mes-donnees', download: '' }, 'Enregistrer mes données'),
      h('button', { type: 'button', onclick: () => choix.click() }, 'Ajouter un fichier'), choix),
    h('p.note', null, date
      ? `Ta version date du ${new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}. Vérifiée ${ilYA(quand)}.`
      : "Cette version n'a pas encore été comparée à la dernière. Ce sera fait à la prochaine ouverture de Vitrine, avec Internet."));
}

function sectionDonnees(ctx) {
  const effacer = (rubrique, nom, question, fait) => h('button', {
    type: 'button',
    onclick: async () => {
      if (!confirm(question)) return;
      try { await vider(rubrique); annoncer(fait); } catch (e) { annoncer(e.message); }
    },
  }, nom);
  return section('Tes données',
    h('p', null, 'Tes vendeurs, tes favoris et ta wishlist restent sur ce PC, dans le dossier « donnees » de Vitrine. Rien n’est envoyé ailleurs, à part les titres à traduire (MyMemory).'),
    etat.local && choixCopie(ctx),
    h('div.actions', null,
      effacer('vus', "Effacer l'historique", 'Effacer les articles vus récemment ?', 'Historique effacé'),
      effacer('favoris', 'Effacer les favoris', 'Effacer tous tes articles favoris ?', 'Favoris effacés'),
      effacer('liste', 'Vider ma wishlist', 'Vider ta wishlist, avec ce que tu as déjà acheté ?', 'Wishlist vidée')));
}

export function reglages(ctx) {
  ctx.titre('Réglages');
  return h('div.page', null, h('h1', null, 'Réglages'),
    h('div.reglages', null, sectionApparence(), sectionPrix(), etat.raccourci && sectionIcone(), sectionTelephone(ctx), sectionAutresPc(), etat.local && sectionRaccourci(), sectionDonnees(ctx)));
}
