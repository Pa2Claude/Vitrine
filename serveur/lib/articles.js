/** Fiche d'un article, quelle que soit la plateforme. */
import * as weidian from './weidian.js';
import * as taobao from './taobao.js';
import * as annuaire from './annuaire.js';
import { dejaVu, parEmpreinte } from './boutiques.js';
import { introuvable } from './reseau.js';
import { Memoire } from './stockage.js';

const fiches = new Memoire({ duree: 10 * 60_000 });
const descriptions = new Memoire({ duree: 60 * 60_000 });

/** Weidian refuse parfois ses pages, par exemple à quelqu'un qui en a trop ouvert : la fiche vient alors d'ailleurs. */
async function articleWeidian(id) {
  try {
    return await weidian.article(id);
  } catch (e) {
    if (e.genre === 'introuvable') throw e;
    return taobao.articleWeidian(id).catch(e2 => { throw e2.genre === 'introuvable' ? e2 : e; });
  }
}

const LIRE = { weidian: articleWeidian, taobao: taobao.article, 1688: taobao.article1688 };

export function lire(plateforme, id) {
  if (!Object.hasOwn(LIRE, plateforme)) throw introuvable("Je ne sais pas afficher les articles de cette plateforme.");
  return fiches.obtenir(`${plateforme}:${id}`, () => LIRE[plateforme](id));
}

/**
 * Les jetons Taobao changent d'un jour à l'autre. Si celui d'un favori ne marche plus,
 * on retrouve l'article dans sa boutique grâce à son titre et sa photo (`empreinte`).
 */
async function lireOuRetrouver(plateforme, id, { boutique, empreinte }) {
  try {
    return await lire(plateforme, id);
  } catch (e) {
    if (plateforme !== 'taobao' || e.genre !== 'introuvable' || !boutique || !empreinte) throw e;
    const retrouve = await parEmpreinte('taobao', boutique, empreinte);
    if (!retrouve || retrouve.id === id) throw e;
    return lire('taobao', retrouve.id);
  }
}

/** En cas de panne, on montre au moins ce que la liste du vendeur avait déjà donné : la photo, le nom et le prix (`partiel`). */
export async function fiche(plateforme, id, ou = {}) {
  let a;
  try {
    a = await lireOuRetrouver(plateforme, id, ou);
  } catch (e) {
    const connu = e.genre !== 'introuvable' && await dejaVu(plateforme, id, ou);
    if (!connu) throw e;
    const { image, prix = null, stock = null, ventes = null, titre, boutique, empreinte } = connu;
    return {
      plateforme, id: connu.id, empreinte, titre, images: image ? [image] : [], prix, prixMax: prix, prixBarre: null, ventes, stock,
      axes: [], modeles: [], port: null, boutique, indisponible: null, descriptionPrete: false, partiel: true,
    };
  }
  if (a.boutique?.id) annuaire.noter(a.boutique);
  const { description, ...reste } = a;
  return { ...reste, descriptionPrete: description !== undefined };
}

export async function description(plateforme, id) {
  if (plateforme === 'weidian') return descriptions.obtenir(id, () => weidian.description(id));
  return (await lire(plateforme, id)).description ?? [];
}
