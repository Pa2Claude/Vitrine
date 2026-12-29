/** Dialogue avec le serveur du site. */
export class ErreurSite extends Error {
  constructor(message, genre) {
    super(message);
    this.genre = genre;
  }
}

const HORS_LIGNE = "Vitrine ne tourne plus sur le PC. Double-clique sur l'icône « Vitrine » du Bureau, puis réessaie.";

/** Une demande faite dès l'arrivée de la page (voir debut.js) : elle ne sert qu'une fois. */
function dejaPartie(chemin, { method, signal }) {
  const partie = !method && dejaParties.get(chemin);
  if (!partie) return null;
  dejaParties.delete(chemin);
  signal?.addEventListener('abort', () => partie.controle.abort(), { once: true });
  return partie.reponse;
}

async function demander(chemin, options) {
  try {
    return await (dejaPartie(chemin, options) ?? fetch(chemin, options));
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ErreurSite(HORS_LIGNE, 'arret');
  }
}

async function lireJson(reponse) {
  if (reponse.status === 401) throw new ErreurSite('Cet appareil n’est plus relié à Vitrine. Sur ton PC, ouvre les réglages et scanne le QR code.', 'cle');
  const valeur = await reponse.json().catch(() => null);
  if (!reponse.ok || !valeur) throw new ErreurSite(valeur?.erreur ?? 'Réponse illisible.', valeur?.genre ?? 'interne');
  return valeur;
}

export const lire = async (chemin, signal) => lireJson(await demander(chemin, { signal }));

export const envoyer = async (chemin, corps, signal) => lireJson(await demander(chemin, {
  method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-Vitrine': '1' }, body: JSON.stringify(corps),
}));

export const envoyerOctets = async (chemin, octets, signal) => lireJson(await demander(chemin, {
  method: 'POST', signal, headers: { 'Content-Type': 'application/octet-stream', 'X-Vitrine': '1' }, body: octets,
}));

/** Lit une réponse envoyée petit à petit : `surMessage` est appelé pour chaque ligne reçue. */
export async function suivre(chemin, surMessage, signal) {
  const reponse = await demander(chemin, { signal });
  if (!reponse.ok) return lireJson(reponse);
  const lecteur = reponse.body.pipeThrough(new TextDecoderStream()).getReader();
  let reste = '';
  let fini = false;
  const traiter = ligne => {
    if (!ligne) return;
    const m = JSON.parse(ligne);
    if (m.e === 'erreur') throw new ErreurSite(m.erreur, m.genre);
    if (m.e === 'fin') fini = true;
    surMessage(m);
  };
  for (;;) {
    const { value, done } = await lecteur.read().catch(e => {
      if (e.name === 'AbortError') throw e;
      throw new ErreurSite(HORS_LIGNE, 'arret');
    });
    if (done) break;
    const lignes = (reste + value).split('\n');
    reste = lignes.pop();
    lignes.forEach(traiter);
  }
  traiter(reste);
  if (!fini) throw new ErreurSite('Le chargement a été coupé.', 'panne');
}
