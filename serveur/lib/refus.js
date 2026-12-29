/** Ce que voit un appareil du Wi-Fi qui n'a pas de clé. La page ne contient aucune de tes données. */
import { createHash } from 'node:crypto';

const STYLE = `
:root{color-scheme:light dark}
body{margin:0;min-height:100vh;box-sizing:border-box;padding:28px 24px 40px;background:#fff;color:#0b0b0d;font:17px/1.55 system-ui,sans-serif}
header,h1{font-weight:700;letter-spacing:-.035em}
header{font-size:22px}
h1{font-size:44px;line-height:1.05;margin:18vh 0 16px}
p{max-width:32em;margin:0 0 12px}
@media (prefers-color-scheme:dark){body{background:#0a0a0c;color:#f7f7f8}}`;

const page = (titre, ...lignes) => `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vitrine</title><style>${STYLE}</style><header>Vitrine</header><h1>${titre}</h1>${lignes.map(l => `<p>${l}</p>`).join('')}`;

const MANQUE = page('Il manque la clé', "Cet appareil n'est pas encore relié à Vitrine.", "Sur ton PC, ouvre Vitrine, va dans <b>Réglages</b>, puis scanne le QR code avec l'appareil photo.");
const PERIME = page('Ce QR code ne marche plus', 'Il change toutes les dix minutes, pour que personne d’autre ne puisse s’en servir.', 'Sur ton PC, retourne dans <b>Réglages</b> et scanne celui qui est affiché maintenant.');

export const pageRefus = avecCode => (avecCode ? PERIME : MANQUE);
export const ENTETES_REFUS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': `default-src 'none'; style-src 'sha256-${createHash('sha256').update(STYLE).digest('base64')}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
};
