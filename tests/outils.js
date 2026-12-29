/** Un faux Internet pour les tests : aucune vraie boutique n'est contactée. */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

/** Dossier de données jetable, à créer AVANT d'importer les modules du serveur. */
export async function donneesJetables() {
  const dossier = await mkdtemp(path.join(os.tmpdir(), 'vitrine-test-'));
  process.env.VITRINE_DONNEES = dossier;
  return { dossier, effacer: () => rm(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }) };
}

/** Un port libre, choisi par Windows : un port tiré au hasard peut déjà servir à un autre programme. */
export const portLibre = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

export const json = (valeur, status = 200) => new Response(JSON.stringify(valeur), { status });
export const vers = adresse => new Response(null, { status: 302, headers: { location: adresse } });

/** Une page Weidian, avec ses données rangées comme sur le vrai site. */
export const pageWeidian = donnees => new Response(`<div data-obj="${JSON.stringify(donnees).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></div>`);

/** Un petit bout de capture d'écran où est écrit « 青木清仓店 » : largeur, hauteur, puis rouge, vert et bleu de chaque point. */
export async function captureDeTest() {
  const octets = gunzipSync(await readFile(new URL('nom.rvb.gz', import.meta.url)));
  return { l: octets.readUInt32LE(0), h: octets.readUInt32LE(4), pixels: new Uint8Array(octets.subarray(8)) };
}

/** Des noms de vendeurs avec un logo collé devant ou derrière, et des noms sans logo qui y ressemblent. */
export async function logosDeTest() {
  const images = JSON.parse(gunzipSync(await readFile(new URL('logos.json.gz', import.meta.url))));
  return images.map(({ b, ...i }) => ({ ...i, pixels: new Uint8Array(Buffer.from(b, 'base64')) }));
}

export const boutiqueWeidian = nom => pageWeidian({ data: { shopHeader: { name: nom, sellerName: '138****0000' } } });
export const articlesWeidian = liste => json({ status: { code: 0 }, result: { itemList: liste.map(([id, nom, prix]) => ({ itemId: id, itemName: nom, itemImg: `https://si.geilicdn.com/${id}.jpg`, price: prix, stock: 3 })) } });
export const articlesOopbuy = liste => json({ success: true, result: { data: liste.map(([id, nom, prix, photo = nom]) => ({ spuNo: id, subject: nom, mainImg: `https://img.alicdn.com/${encodeURIComponent(photo)}.jpg`, priceCNY: prix })) } });

/** `routes` : [morceau d'adresse, réponse ou fonction(url)] — la première qui correspond gagne. */
export function fauxInternet(routes) {
  const visites = [];
  const appeler = async (u, options) => {
    const adresse = String(u);
    visites.push(adresse);
    for (const [morceau, reponse] of routes) {
      if (!adresse.includes(morceau)) continue;
      const r = typeof reponse === 'function' ? await reponse(adresse, options) : reponse;
      if (r instanceof Error) throw r;
      return r.clone();
    }
    return new Response('introuvable', { status: 404 });
  };
  return { appeler, visites };
}
