/* Ce qui n'attend pas le reste du site : l'apparence, pour éviter un éclair, et les premières demandes au PC. */
const modeSombre = matchMedia('(prefers-color-scheme: dark)');

/** Partagé avec la page Réglages. Le premier choix est celui de départ. Chaque appareil garde les siens. */
const APPARENCES = { theme: ['auto', 'clair', 'sombre'], accent: ['corail', 'bleu', 'violet', 'vert', 'orange'] };
const apparence = {
  lire(quoi) {
    try {
      const nom = localStorage.getItem(quoi);
      if (APPARENCES[quoi].includes(nom)) return nom;
    } catch { /* stockage refusé par le navigateur */ }
    return APPARENCES[quoi][0];
  },
  choisir(quoi, nom) {
    try { localStorage.setItem(quoi, nom); } catch { /* le choix durera jusqu'à la fermeture de la page */ }
    this.appliquer({ [quoi]: nom });
  },
  /** « auto » suit l'appareil : sombre s'il est en mode sombre. */
  appliquer({ theme = this.lire('theme'), accent = this.lire('accent') } = {}) {
    const racine = document.documentElement;
    racine.dataset.theme = theme === 'auto' ? (modeSombre.matches ? 'sombre' : 'clair') : theme;
    racine.dataset.accent = accent;
    document.querySelector('meta[name="theme-color"]').content = racine.dataset.theme === 'sombre' ? '#0a0a0c' : '#ffffff';
  },
};

apparence.appliquer();
modeSombre.addEventListener('change', () => apparence.appliquer());

/** Les données de la première page, demandées pendant que le reste du site se charge. `api.js` les reprend. */
const dejaParties = new Map();
{
  const { pathname } = location;
  const page = { '/': '/api/resume', '/wishlist': '/api/envies' }[pathname] ?? (/^\/boutique\/\w+\/\d+$/.test(pathname) ? '/api' + pathname : null);
  for (const chemin of ['/api/depart', page].filter(Boolean)) {
    const controle = new AbortController();
    const reponse = fetch(chemin, { signal: controle.signal });
    reponse.catch(() => {}); // la page qui la reprend expliquera l'échec
    dejaParties.set(chemin, { reponse, controle });
  }
}
