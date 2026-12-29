/** Une capture d'écran : elle est préparée ici, puis lue par le PC. Elle ne va jamais sur Internet. */
import { envoyerOctets } from './api.js';

/** Assez pour une capture d'iPhone ou d'écran de PC ; au-delà, on réduit. */
const POINTS_MAX = 3_200_000;
const COTE_MIN = 16;

/** Ouvre l'image choisie et la dessine sur une toile. */
export async function preparer(fichier) {
  let image;
  try {
    image = await createImageBitmap(fichier);
  } catch {
    throw new Error("Cette image ne s'ouvre pas ici. Fais plutôt une capture d'écran, ou choisis une photo en JPG ou PNG.");
  }
  if (Math.min(image.width, image.height) < COTE_MIN) throw new Error('Cette image est trop petite pour y lire un nom.');
  // Une capture de page entière est très longue : le nom du vendeur est toujours en haut.
  const haut = Math.min(image.height, Math.max(2600, Math.round(image.width * 2.6)));
  const echelle = Math.min(1, Math.sqrt(POINTS_MAX / (image.width * haut)));
  const toile = document.createElement('canvas');
  toile.width = Math.max(COTE_MIN, Math.floor(image.width * echelle));
  toile.height = Math.max(COTE_MIN, Math.floor(haut * echelle));
  const dessin = toile.getContext('2d', { alpha: false, willReadFrequently: true });
  dessin.imageSmoothingQuality = 'high';
  dessin.drawImage(image, 0, 0, image.width, haut, 0, 0, toile.width, toile.height);
  image.close();
  return toile;
}

/**
 * Envoie les couleurs de la toile au PC, qui rend le nom du vendeur et l'endroit où il l'a vu.
 * @returns {Promise<{ nom: string | null, choix: { nom: string, zone: object, coupe: boolean, sur: boolean, principal: boolean }[], titres: string[] }>}
 */
export function lireCapture(toile, signal) {
  const { width: l, height: h } = toile;
  const { data } = toile.getContext('2d').getImageData(0, 0, l, h);
  const couleurs = new Uint8Array(l * h * 3);
  for (let i = 0, j = 0; j < couleurs.length; i += 4) {
    couleurs[j++] = data[i];
    couleurs[j++] = data[i + 1];
    couleurs[j++] = data[i + 2];
  }
  return envoyerOctets(`/api/capture?l=${l}&h=${h}`, couleurs, signal);
}
