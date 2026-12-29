import { h, icone } from '../dom.js';

/** Titre d'une erreur de chargement : introuvable, site arrêté, ou panne. */
export const titreErreur = (e, introuvable, panne) => (e.genre === 'introuvable' ? introuvable : e.genre === 'arret' ? 'Vitrine est arrêté' : panne);

/** Encadré pour une page vide, une erreur ou une explication. `seul` : la page ne contient rien d'autre, donc c'est son grand titre. */
export function panneau({ titre, texte, actions = [], alerte = false, seul = false }) {
  return h('div.panneau', alerte ? { role: 'alert' } : null,
    alerte && icone('alerte'),
    h(seul ? 'h1' : 'h2', null, titre),
    [texte].flat().filter(Boolean).map(t => (typeof t === 'string' ? h('p', null, t) : t)),
    actions.length > 0 && h('div.actions', null, actions));
}
