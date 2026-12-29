/** Une boutique : tous les articles du vendeur, avec recherche, filtres et tri. */
import { avatar, langue, nomDe } from '../avatar.js';
import { cartesVides, rangee, reserveDeCartes } from '../carte.js';
import { aligner, annoncer, copier, ecrireNombre, h, icone, ilYA, lienExterne, photo, pluriel } from '../dom.js';
import { basculerBoutiqueFavorite, enYuans, etat, garderBoutique, modifier, observer } from '../etat.js';
import { vignette } from '../images.js';
import { boutonKakobuy } from '../kakobuy.js';
import { lienOrigine, PLATEFORMES } from '../liens.js';
import { boutiqueEnMemoire, chargerBoutique, chargerRayons, tousLesArticles } from '../memoire.js';
import { lireMarques, rayonsDeMarque } from '../rayons.js';
import { titreCarte, traductionEpuisee, traduireTitre } from '../titres.js';
import { compterTypes, filtrer, SANS_MARQUE, TRIS } from '../tri.js';
import { panneau, titreErreur } from './panneau.js';

/** Nombre de cartes ajoutées à la fois : un petit écran en montre moins. */
const PAQUET = matchMedia('(max-width: 700px)').matches ? 24 : 60;

/** Le haut de la page : une couverture faite de ses photos, son nom et ses boutons. */
function devant(ctx, plateforme, id) {
  const cle = `${plateforme}:${id}`;
  const origine = lienOrigine('boutique', plateforme, id);
  const garde = () => etat.perso.boutiques[cle];
  let connue = null;
  const moi = () => ({ plateforme, id, nom: connue?.nom ?? garde()?.nom ?? `Boutique ${id}`, logo: connue?.logo ?? garde()?.logo });

  const mur = h('div.mur');
  const rond = h('div');
  const nom = h('h1');
  const infos = h('p.infos');
  const favori = h('button', { type: 'button' }, icone('coeur'), h('span'), h('span.court'));
  const signet = h('button', { type: 'button' }, icone('signet'), h('span'));
  const surnom = h('input', { id: 'surnom', maxlength: 40, autocomplete: 'off', placeholder: 'Exemple : jeans TikTok' });
  const formulaire = h('form.surnommer', { hidden: true }, h('label', { for: 'surnom' }, 'Ton surnom pour ce vendeur'), surnom, h('button.principal', { type: 'submit' }, 'Valider'));
  let rondMontre = null;

  function dessiner() {
    const g = garde();
    const vrai = connue?.nom ?? g?.nom ?? '…';
    const montre = g?.surnom || vrai;
    ctx.titre(montre === '…' ? 'Boutique' : montre);
    nom.textContent = montre;
    if (langue(montre)) nom.lang = langue(montre); else nom.removeAttribute('lang');
    const { logo } = moi();
    if (rondMontre !== (logo ?? vrai)) rond.replaceChildren(avatar({ plateforme, id, nom: vrai, logo }));
    rondMontre = logo ?? vrai;
    infos.replaceChildren(...[
      g?.surnom && h('span', { lang: langue(vrai) }, vrai), PLATEFORMES[plateforme], connue?.ville,
      connue?.abonnes && pluriel(connue.abonnes, 'abonné'),
      connue?.fidelite > 0 && `${Math.round(connue.fidelite)}\u00a0% des clients rachètent`,
    ].filter(Boolean).flatMap((x, i) => (i ? ['\u00a0· ', x] : [x])));
    favori.setAttribute('aria-pressed', !!g?.favori);
    favori.classList.toggle('principal', !g?.favori);
    favori.children[1].textContent = g?.favori ? 'En favori' : 'Mettre en favori';
    favori.children[2].textContent = g?.favori ? 'En favori' : 'Favori'; // sur un petit écran
    signet.setAttribute('aria-pressed', !!g);
    signet.lastChild.textContent = g ? 'Enregistrée' : 'Enregistrer';
  }

  favori.addEventListener('click', () => { basculerBoutiqueFavorite(moi()); });
  signet.addEventListener('click', () => {
    const g = garde();
    if (!g) return void garderBoutique(moi());
    modifier('boutiques', cle, null);
    annoncer(g.favori ? 'Retirée de tes vendeurs et de tes favoris' : 'Retirée de tes vendeurs', { texte: 'Annuler', faire: () => modifier('boutiques', cle, g) });
  });
  formulaire.addEventListener('submit', e => {
    e.preventDefault();
    formulaire.hidden = true;
    garderBoutique(moi(), { surnom: surnom.value.trim() || undefined });
  });
  const surnommer = () => {
    formulaire.hidden = !formulaire.hidden;
    if (formulaire.hidden) return;
    surnom.value = garde()?.surnom ?? '';
    surnom.focus();
  };
  observer(r => { if (r === 'boutiques') dessiner(); }, ctx.signal);

  dessiner();
  const el = h('header.devant.pleine-largeur', null,
    h('div.couverture', { 'aria-hidden': 'true' }, mur),
    h('div.devant-qui', null, rond, h('div', null, nom, infos)),
    h('div.actions', null, favori, signet,
      h('details.plus', null,
        h('summary', { 'aria-label': 'Plus de choix' }, icone('autres')),
        h('div', null,
          h('button', { type: 'button', onclick: surnommer }, icone('crayon'), 'Donner un surnom'),
          h('button', { type: 'button', onclick: () => copier(moi().nom, 'Nom copié') }, icone('copier'), 'Copier le nom'),
          h('button', { type: 'button', onclick: () => copier(origine, 'Lien de la boutique copié') }, icone('copier'), 'Copier le lien'),
          lienExterne('a.bouton', origine, icone('externe'), `Voir sur ${PLATEFORMES[plateforme]}`),
          boutonKakobuy({ type: 'boutique', plateforme, id }, 'a.bouton', icone('externe'), 'Copier et ouvrir Kakobuy')))),
    formulaire);
  return {
    el,
    mettreAJour(i) { connue = i; dessiner(); },
    /** La couverture se fait une seule fois, avec les premières photos de la boutique. */
    couvrir(articles) {
      if (mur.firstChild) return;
      const images = [...new Set(articles.map(a => a.image).filter(Boolean))].slice(0, 10);
      if (images.length < 5) return;
      mur.replaceChildren(...images.map(i => photo(vignette(i), { paresseux: false, secours: i })));
      ctx.lueur(images);
    },
  };
}

/** Range la boutique par marque, d'après les titres et les rayons du vendeur. */
function parMarque(b, tous, duVendeur) {
  const lues = lireMarques(tous, duVendeur);
  const parCle = new Map(tous.map(a => [a.empreinte, a]));
  const comptes = new Map();
  for (const [marque, { rayons }] of duVendeur) {
    for (const r of rayons) for (const e of b.duRayon.get(r.id) ?? []) if (parCle.has(e)) lues.de(parCle.get(e)).add(marque);
  }
  let sans = 0;
  for (const a of tous) {
    const siennes = lues.de(a);
    if (!siennes.size) sans++;
    for (const m of siennes) comptes.set(m, (comptes.get(m) ?? 0) + 1);
  }
  // Un rayon pas encore ouvert : le vendeur dit combien il contient d'articles.
  for (const [marque, { rayons }] of duVendeur) {
    if (rayons.some(r => !b.duRayon.has(r.id))) comptes.set(marque, Math.max(comptes.get(marque) ?? 0, rayons.reduce((s, r) => s + r.n, 0)));
  }
  const marques = [...comptes].filter(([, n]) => n > 0).map(([id, n]) => ({ id, n, nom: lues.nom(id) })).sort((x, y) => x.nom.localeCompare(y.nom, 'fr', { sensitivity: 'base' }));
  return { marques, sans, de: lues.de, nom: lues.nom };
}

/** Le contenu de la boutique, refait seulement quand des articles arrivent. Les marques ne sont lues que si un filtre en a besoin. */
function classeur() {
  let cle = '', resultat = null;
  return b => {
    const nouvelle = [b.articles.size, b.anciens.size, b.duRayon.size, b.rayons.length, b.lu].join();
    if (cle === nouvelle && resultat.b === b) return resultat;
    cle = nouvelle;
    const tous = tousLesArticles(b);
    const duVendeur = rayonsDeMarque(b.rayons);
    let lues = null;
    return resultat = { b, tous, duVendeur, lues: () => lues ??= parMarque(b, tous, duVendeur) };
  };
}

export function boutique(ctx) {
  const { plateforme, id } = ctx.params;
  const lire = nom => ctx.query.get(nom) ?? '';
  const choix = { q: lire('q'), type: lire('type'), tri: lire('tri') || 'vendeur', min: lire('min'), max: lire('max'), marque: lire('marque'), rayon: lire('rayon'), stock: lire('stock') === '1', nouveau: lire('nouveau') === '1' };
  let limite = ctx.souvenir?.limite ?? PAQUET;
  ctx.retenir = () => ({ limite });

  let typeMontre = '';
  let b = boutiqueEnMemoire(plateforme, id);
  let enCours = false;
  const laBoutique = { plateforme, id, nom: '' }; // complétée quand la fiche du vendeur arrive
  const carteDe = reserveDeCartes();
  const classer = classeur();
  let rayonsEnCours = null; // pendant qu'on ouvre un rayon du vendeur : ce qui en est déjà arrivé

  const tete = devant(ctx, plateforme, id);
  const q = h('input', { id: 'filtre-q', type: 'search', placeholder: 'Ex. : jean noir', autocomplete: 'off', enterkeyhint: 'search' });
  const tri = h('select', { id: 'filtre-tri' });
  const { piste: types, fleches, verifier } = rangee([], 'div.types', { role: 'group', 'aria-label': "Type d'article" });
  const min = h('input', { id: 'filtre-min', type: 'number', min: 0, inputmode: 'decimal', placeholder: 'min' });
  const max = h('input', { id: 'filtre-max', type: 'number', min: 0, inputmode: 'decimal', placeholder: 'max' });
  const nouveau = h('input', { id: 'filtre-nouveau', type: 'checkbox' });
  const stock = h('input', { id: 'filtre-stock', type: 'checkbox' });
  const marque = h('select', { id: 'filtre-marque' });
  const rayon = h('select', { id: 'filtre-rayon' });
  const blocMarque = h('div.choix', { hidden: true }, h('label', { for: 'filtre-marque' }, 'Marque'), marque);
  const blocRayon = h('div.choix', { hidden: true }, h('label', { for: 'filtre-rayon' }, 'Rayon du vendeur'), rayon);
  const nombreFiltres = h('small');
  const boutonFiltres = h('button.filtres', { type: 'button', 'aria-controls': 'filtres', onclick: () => montrerFiltres(options.hidden) }, icone('reglages'), h('span', null, 'Filtres'), nombreFiltres);
  const blocNouveau = h('label.case', { for: 'filtre-nouveau' }, nouveau, 'Nouveautés seulement');
  const blocStock = h('label.case', { for: 'filtre-stock' }, stock, 'Cacher les épuisés');
  const compte = h('p.compte', { role: 'status' });
  const actualiser = h('button.discret', { type: 'button', hidden: true, onclick: () => charger(true) }, icone('rafraichir'), h('span', null, 'Actualiser'));
  const notes = h('div.notes');
  const grille = h('div.grille');
  const sentinelle = h('div.sentinelle', { 'aria-hidden': 'true' });

  q.value = choix.q;
  min.value = choix.min;
  max.value = choix.max;
  nouveau.checked = choix.nouveau;
  stock.checked = choix.stock;

  const euros = v => (v === '' || !(Number(v) >= 0) ? null : etat.taux ? enYuans(Number(v)) : Number(v));
  const criteres = classe => {
    const duRayon = choix.rayon && (rayonsEnCours?.get(choix.rayon) ?? b.duRayon.get(choix.rayon) ?? new Set());
    return { ...choix, min: euros(choix.min), max: euros(choix.max), marquesDe: choix.marque ? classe.lues().de : null, dansRayon: choix.rayon ? a => duRayon.has(a.empreinte) : null };
  };
  /** Les filtres en service, chacun avec son nom et de quoi le retirer. */
  const enService = () => [
    choix.marque && { nom: choix.marque === SANS_MARQUE ? 'Marque pas écrite' : b ? classer(b).lues().nom(choix.marque) : choix.marque, retirer: { marque: '' } },
    choix.rayon && { nom: nomRayon(choix.rayon), retirer: { rayon: '' } },
    (choix.min || choix.max) && { nom: `${choix.min && choix.max ? `${choix.min} à ${choix.max}` : choix.min ? `dès ${choix.min}` : `jusqu’à ${choix.max}`} ${etat.taux ? '€' : '¥'}`, retirer: { min: '', max: '' } },
    choix.nouveau && { nom: 'Nouveautés', retirer: { nouveau: false } },
    choix.stock && { nom: 'Sans les épuisés', retirer: { stock: false } },
  ].filter(Boolean);
  const reglesActives = () => enService().length;
  const filtres = () => choix.q || choix.type || reglesActives();

  /** Le nom d'un rayon en français. S'il faut le traduire, la page est redessinée quand la traduction arrive. */
  const enArticle = r => ({ titre: { zh: r.nom } });
  const enFrancais = r => (/[\u3400-\u9fff]/.test(r.nom) ? titreCarte(enArticle(r)) : r.nom);
  const nomRayon = id => {
    const trouver = liste => liste.reduce((t, r) => t ?? (r.id === id ? r : trouver(r.dedans ?? [])), null);
    const r = trouver(b?.rayons ?? []);
    return r ? enFrancais(r) : 'Rayon';
  };

  function montrerFiltres(ouvert) {
    options.hidden = !ouvert;
    boutonFiltres.setAttribute('aria-expanded', String(ouvert));
    if (ouvert && b?.articles.size) dessinerRayons(classer(b));
  }

  function changer(plus) {
    Object.assign(choix, plus);
    limite = PAQUET;
    const p = new URLSearchParams();
    for (const [cle, v] of Object.entries(choix)) if (v && !(cle === 'tri' && v === 'vendeur')) p.set(cle, v === true ? '1' : v);
    history.replaceState(history.state, '', location.pathname + (p.size ? `?${p}` : ''));
    dessiner();
    // Les nouveaux résultats se lisent depuis le début, pas depuis le milieu de la page.
    if (repere.getBoundingClientRect().top < 0) repere.scrollIntoView();
  }

  /** Remet les champs du panneau comme les filtres en service. */
  function accorder() {
    Object.assign(min, { value: choix.min });
    Object.assign(max, { value: choix.max });
    nouveau.checked = choix.nouveau;
    stock.checked = choix.stock;
  }

  function effacer() {
    q.value = '';
    changer({ q: '', type: '', min: '', max: '', marque: '', rayon: '', stock: false, nouveau: false });
    accorder();
  }

  /** Les articles d'un rayon ne sont lus que si tu l'ouvres. Une marque peut avoir plusieurs rayons : t-shirts, chaussures… */
  let ouverture = null;
  async function ouvrirRayons() {
    ouverture?.abort();
    rayonsEnCours = null;
    if (!b) return;
    const voulus = [choix.rayon, ...(classer(b).duVendeur.get(choix.marque)?.rayons ?? []).map(r => r.id)].filter(n => n && !b.duRayon.has(n));
    if (!voulus.length) return;
    const moi = ouverture = new AbortController();
    ctx.signal.addEventListener('abort', () => moi.abort(), { once: true });
    rayonsEnCours = new Map(voulus.map(n => [n, new Set()]));
    dessiner();
    try {
      await chargerRayons(b, voulus, recus => { if (ouverture === moi) { rayonsEnCours = recus; dessiner(); } }, moi.signal);
    } catch (e) {
      if (e.name === 'AbortError' || ouverture !== moi) return;
      annoncer(`Ce rayon ne s’ouvre pas : ${e.message}`);
    }
    if (ouverture !== moi) return;
    rayonsEnCours = null;
    dessiner();
  }

  let attente;
  const bientot = f => { clearTimeout(attente); attente = setTimeout(f, 140); };
  q.addEventListener('input', () => bientot(() => changer({ q: q.value.trim() })));
  min.addEventListener('input', () => bientot(() => changer({ min: min.value })));
  max.addEventListener('input', () => bientot(() => changer({ max: max.value })));
  tri.addEventListener('change', () => changer({ tri: tri.value }));
  nouveau.addEventListener('change', () => changer({ nouveau: nouveau.checked }));
  stock.addEventListener('change', () => changer({ stock: stock.checked }));
  marque.addEventListener('change', () => { changer({ marque: marque.value }); ouvrirRayons(); });
  rayon.addEventListener('change', () => { changer({ rayon: rayon.value }); ouvrirRayons(); });

  // Les boutons sont réutilisés : la ligne garde sa position et le clavier garde sa place.
  const puces = new Map();
  function puce({ id, nom, n }) {
    if (!puces.has(id)) puces.set(id, h('button.puce', { type: 'button', onclick: () => changer({ type: choix.type === id ? '' : id }) }, nom, h('small')));
    const el = puces.get(id);
    el.setAttribute('aria-pressed', String(choix.type === id));
    el.lastChild.textContent = n;
    return el;
  }

  function dessinerTypes(tous, c) {
    const comptes = compterTypes(tous, c);
    const total = comptes.reduce((s, t) => s + t.n, 0);
    aligner(types, [{ id: '', nom: 'Tout', n: total }, ...comptes.filter(t => t.n > 0 || t.id === choix.type)].map(puce));
    verifier();
    if (typeMontre === choix.type) return;
    typeMontre = choix.type;
    // Les types défilent sur une ligne : on amène celui qui est choisi à l'écran.
    setTimeout(() => {
      const actif = puces.get(choix.type);
      if (actif) types.scrollLeft = actif.offsetLeft - (types.clientWidth - actif.offsetWidth) / 2;
    });
  }

  /** Remplit une liste à choix, seulement si elle a changé : sinon elle se refermerait pendant que tu choisis. */
  function remplir(liste, premiere, groupes, valeur) {
    const signature = JSON.stringify(groupes);
    if (liste.signature !== signature) {
      liste.signature = signature;
      const option = ({ id, nom, n }) => h('option', { value: id }, n ? `${nom} (${ecrireNombre(n)})` : nom);
      liste.replaceChildren(h('option', { value: '' }, premiere), ...groupes.map(g => (g.dedans ? h('optgroup', { label: g.nom }, g.dedans.map(option)) : option(g))));
    }
    liste.value = valeur;
  }

  function dessinerRayons({ lues, tous }) {
    const { marques, sans } = lues();
    // Une seule marque sur deux articles n'aide pas à trier.
    blocMarque.hidden = !choix.marque && marques.length < 2 && !(marques[0]?.n > 2);
    remplir(marque, 'Toutes les marques', [...marques, ...(sans && sans < tous.length ? [{ id: SANS_MARQUE, nom: 'Marque pas écrite', n: sans }] : [])], choix.marque);
    blocRayon.hidden = !b.rayons.length;
    const visiter = liste => liste.flatMap(r => {
      if (/[\u3400-\u9fff]/.test(r.nom)) traduireTitre(enArticle(r), () => { if (!ctx.signal.aborted) bientotRayons(); });
      const nom = enFrancais(r);
      return r.dedans ? [{ nom, dedans: [{ id: r.id, nom: `Tout le rayon ${nom}`, n: r.n }, ...r.dedans.map(d => ({ id: d.id, nom: enFrancais(d), n: d.n }))] }] : [{ id: r.id, nom, n: r.n }];
    });
    remplir(rayon, 'Tous les rayons', visiter(b.rayons), choix.rayon);
  }
  let redessin;
  const bientotRayons = () => { clearTimeout(redessin); redessin = setTimeout(dessiner, 60); };

  function dessinerOutils(tous) {
    const ventes = tous.some(a => a.ventes > 0);
    const voulus = Object.entries(TRIS).filter(([cle]) => cle !== 'ventes' || ventes);
    if (tri.options.length !== voulus.length) {
      tri.replaceChildren(...voulus.map(([cle, nom]) => h('option', { value: cle }, cle === 'vendeur' && plateforme === 'taobao' ? 'Ordre de la boutique' : nom)));
    }
    tri.value = choix.tri;
    const n = tous.filter(a => a.nouveau).length;
    blocNouveau.hidden = !n && !choix.nouveau;
    blocNouveau.lastChild.textContent = `Nouveautés seulement (${n})`;
    blocStock.hidden = !tous.some(a => a.stock === 0) && !choix.stock;
    nombreFiltres.textContent = reglesActives() || '';
  }

  function dessinerNotes() {
    notes.replaceChildren(...[
      b?.alerte && h('p.note.alerte', null, `${b.alerte} Tu vois la dernière version enregistrée.`),
      b?.tronque && h('p.note', null, plateforme === 'weidian'
        ? `Weidian ne laisse lire que les ${ecrireNombre(b.articles.size)} articles les plus récents de cette boutique. ${b.rayons.length ? 'Pour les plus anciens, choisis un rayon du vendeur dans les filtres.' : 'Pour voir les autres, ouvre-la sur Weidian.'}`
        : 'Cette boutique est très grande : la liste est peut-être incomplète.'),
      traductionEpuisee() && h('p.note', null, "La traduction gratuite est épuisée pour aujourd'hui : certains titres restent abrégés."),
    ].filter(Boolean));
  }

  /** Les nouvelles arrivent souvent par paquets : on redessine une seule fois pour toutes. */
  let prevu = 0;
  const dessinerBientot = () => { prevu ||= requestAnimationFrame(() => { if (!ctx.signal.aborted) dessiner(); }); };

  function dessiner() {
    cancelAnimationFrame(prevu);
    prevu = 0;
    const classe = b && classer(b);
    const tous = classe?.tous ?? [];
    dessinerNotes();
    if (!tous.length) {
      compte.textContent = enCours ? 'Je charge les articles…' : '';
      outils.hidden = actualiser.hidden = true;
      sentinelle.hidden = true;
      if (enCours) aligner(grille, cartesVides(12));
      else grille.replaceChildren(panneau({ titre: 'Cette boutique est vide', texte: "Le vendeur n'a aucun article en ligne pour le moment." }));
      return;
    }
    outils.hidden = false;
    actualiser.hidden = enCours;
    const c = criteres(classe);
    const visibles = filtrer(tous, c);
    dessinerTypes(tous, c);
    dessinerOutils(tous);
    if (!options.hidden) dessinerRayons(classe);
    actifs.replaceChildren(...enService().map(({ nom, retirer }) => h('button.puce.retirer', { type: 'button', 'aria-label': `Retirer le filtre ${nom}`, onclick: () => { changer(retirer); accorder(); ouvrirRayons(); } }, nom, icone('fermer'))));
    compte.textContent = !visibles.length && rayonsEnCours ? 'J’ouvre le rayon du vendeur…' : [
      filtres() ? `${pluriel(visibles.length, 'article')} sur ${ecrireNombre(tous.length)}` : pluriel(tous.length, 'article'),
      plateforme === 'taobao' && 'prix à quelques % près',
      rayonsEnCours ? 'j’ouvre le rayon…' : enCours ? 'mise à jour…' : b.lu && `à jour ${ilYA(b.lu)}`,
    ].filter(Boolean).join(' · ');
    if (!visibles.length && rayonsEnCours) aligner(grille, cartesVides(8));
    else if (visibles.length) aligner(grille, visibles.slice(0, limite).map(a => carteDe(a, { boutique: laBoutique })));
    else {
      grille.replaceChildren(panneau({
        titre: 'Aucun article ne correspond', texte: 'Essaie un autre mot ou retire un filtre.',
        actions: [h('button.principal', { type: 'button', onclick: effacer }, 'Effacer les filtres')],
      }));
    }
    sentinelle.hidden = visibles.length <= limite;
    guetteur.unobserve(sentinelle); // relance l'observation même si le bas de page est resté visible
    guetteur.observe(sentinelle);
  }

  const guetteur = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting || sentinelle.hidden) return;
    limite += PAQUET;
    dessiner();
  }, { rootMargin: '1200px' });
  ctx.signal.addEventListener('abort', () => guetteur.disconnect());

  let rayonsOuverts = false; // un rayon demandé par l'adresse de la page ne s'ouvre qu'une fois
  async function charger(frais) {
    if (enCours) return;
    enCours = true;
    tete.el.hidden = false;
    dessiner();
    try {
      await chargerBoutique(plateforme, id, nouvelle => {
        b = nouvelle;
        presenter();
        dessinerBientot();
        if (!rayonsOuverts && b.rayons.length && (choix.rayon || choix.marque)) { rayonsOuverts = true; ouvrirRayons(); }
      }, { frais, signal: ctx.signal });
      enCours = false;
      dessiner();
    } catch (e) {
      if (e.name === 'AbortError') return;
      enCours = false;
      if (b?.articles.size) {
        b.alerte = e.message;
        return dessiner();
      }
      outils.hidden = true;
      compte.textContent = '';
      const titre = titreErreur(e, 'Boutique introuvable', 'La boutique ne répond pas');
      // Sans nom à montrer, l'en-tête ne sert à rien.
      const anonyme = !laBoutique.nom && !etat.perso.boutiques[`${plateforme}:${id}`];
      tete.el.hidden = anonyme;
      if (anonyme) ctx.titre(titre);
      grille.replaceChildren(panneau({
        titre, texte: e.message, seul: anonyme,
        actions: [h('button.principal', { type: 'button', onclick: () => charger(true) }, 'Réessayer'), lienExterne('a.bouton', lienOrigine('boutique', plateforme, id), `Voir sur ${PLATEFORMES[plateforme]}`)],
      }));
    }
  }

  // Sur PC, tout tient sur une ligne qui reste sous la barre du haut. Sur téléphone, seule la ligne des types reste, pour laisser la place aux articles.
  const outils = h('div.outils', { hidden: true },
    h('div.outils-recherche', null,
      h('label.cache', { for: 'filtre-q' }, 'Chercher dans la boutique'), q,
      h('label.cache', { for: 'filtre-tri' }, 'Trier'), tri),
    h('div.outils-types', null, boutonFiltres, types, fleches));
  const options = h('div.options', { id: 'filtres' },
    blocMarque, blocRayon,
    h('fieldset.prix', null, h('legend.cache', null, 'Prix en euros'), h('label', { for: 'filtre-min' }, 'Prix de'), min, h('label', { for: 'filtre-max' }, 'à'), max, h('span', null, etat.taux ? '€' : '¥')),
    blocNouveau, blocStock);
  const actifs = h('div.actifs');
  const repere = h('div.repere', null, compte, actualiser, actifs);
  montrerFiltres(reglesActives() > 0);
  const presenter = () => {
    if (b?.infos) { Object.assign(laBoutique, b.infos); tete.mettreAJour(b.infos); }
    if (b?.articles.size) tete.couvrir([...b.articles.values()]);
  };
  const autres = ctx.query.get('de');
  const page = h('div.page.pleine', null,
    tete.el,
    autres && h('p.note', null, 'Ouverte directement, car ce vendeur porte exactement ce nom. ', h('a', { href: `/chercher?${new URLSearchParams({ q: autres, tout: '1' })}` }, 'Voir les autres résultats')),
    outils, options, repere, notes, grille, sentinelle);

  presenter();
  // En revenant d'une fiche, la boutique en mémoire suffit tant qu'elle est récente.
  if (ctx.souvenir && b?.complete && Date.now() - b.lu < 20 * 60_000) dessiner();
  else charger(false);
  return page;
}
