/** Lancé par « Ouvrir Vitrine », juste avant le site. Un problème ici n'empêche jamais Vitrine de s'ouvrir. */
import { mettreAJour } from './lib/miseajour.js';

await mettreAJour();
process.stdout.write('', () => process.exit(0));
