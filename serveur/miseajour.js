/** Lancé par « Ouvrir Vitrine », juste avant le site. Un problème ici n'empêche jamais Vitrine de s'ouvrir. */
import { mettreAJour } from './lib/miseajour.js';

// « --neuf » : l'installateur vient de tout télécharger, il n'y a rien à chercher.
if (!process.argv.includes('--neuf')) await mettreAJour();
process.stdout.write('', () => process.exit(0));
