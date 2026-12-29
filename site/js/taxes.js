/**
 * Idée des taxes à l'arrivée en France, pour un colis venu de Chine. Règles lues sur douane.gouv.fr le 28/12/2026 :
 *   - jusqu'à 150 €, un droit de 3 € par type d'article ; au-dessus, un pourcentage qui dépend de l'article ;
 *   - des frais de traitement de 2 € par type d'article, sans plafond ;
 *   - la TVA à 20 %, sur le prix, la livraison et les droits.
 */
export const PAGE_DOUANE = 'https://www.douane.gouv.fr/petits-colis-ce-qui-change-pour-vos-achats-en-ligne';
export const PAGE_CONTREFACON = 'https://www.douane.gouv.fr/comment-eviter-les-contrefacons';

const TVA = 0.2;
const DROIT_PAR_TYPE = 3;
const FRAIS_PAR_TYPE = 2;
const PLAFOND_DROIT = 150;

/**
 * @param {number} euros valeur des articles, sans la livraison
 * @param {number} types nombre de types d'articles différents
 * @returns {{droits: number|null, frais: number, tva: number}} `droits: null` quand ils dépendent de l'article
 */
export function estimerTaxes(euros, types) {
  const droits = euros <= PLAFOND_DROIT ? types * DROIT_PAR_TYPE : null;
  return { droits, frais: types * FRAIS_PAR_TYPE, tva: (euros + (droits ?? 0)) * TVA };
}
