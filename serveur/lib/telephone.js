/**
 * Accès depuis un téléphone, sur le même Wi-Fi.
 * Désactivé au départ : le site n'écoute alors que sur ce PC. Une fois activé, un téléphone entre en scannant un QR code qui ne vaut
 * que dix minutes. Il reçoit alors une clé rien qu'à lui, que tu peux lui retirer depuis les réglages.
 */
import crypto from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import { ecrire, lire } from './stockage.js';
import { qrCode } from './qrcode.js';

const FICHIER = 'telephone.json';
const TEMOIN = 'vitrine_cle';
const DUREE_CODE = 10 * 60_000;
/** Un QR code affiché reste valable au moins ce temps-là. */
const RESTE_MIN = 2 * 60_000;
const TELEPHONES_MAX = 10;

let reglage = null; // { actif, telephones: [{ id, nom, empreinte, ajoute, vu }] } : seule l'empreinte des clés est gardée
let invitation = null; // { code, fin } : le QR code du moment, jamais écrit sur le disque
let ecoute = null; // { serveur, ip, port }
let probleme = null;

const nouvelleCle = () => crypto.randomBytes(12).toString('base64url');
const empreinte = cle => crypto.createHash('sha256').update(String(cle)).digest('base64url');
const enregistrer = () => ecrire(FICHIER, () => reglage);

async function charger() {
  if (reglage) return reglage;
  const garde = await lire(FICHIER);
  // Avant, une seule clé servait à tous les téléphones : celui qui l'a déjà continue d'entrer.
  const ancien = garde?.cle && { id: 'premier', nom: 'Téléphone', empreinte: empreinte(garde.cle), ajoute: 0, vu: 0 };
  reglage ??= { actif: !!garde?.actif, telephones: garde?.telephones ?? [ancien].filter(Boolean) };
  return reglage;
}

const privee = ip => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);

/** Adresse de ce PC sur le Wi-Fi ou le câble, en ignorant les cartes réseau virtuelles. */
export function adresseLocale(cartes = os.networkInterfaces()) {
  if (process.env.VITRINE_IP) return process.env.VITRINE_IP;
  const trouvees = [];
  for (const [nom, adresses] of Object.entries(cartes)) {
    if (/virtual|vmware|vbox|hyper-v|vethernet|wsl|docker|tailscale|zerotier|bluetooth|loopback|vpn|tap|tun/i.test(nom)) continue;
    for (const a of adresses ?? []) {
      if (a.family === 'IPv4' && !a.internal && privee(a.address)) {
        trouvees.push({ ip: a.address, rang: /wi-?fi|wlan|sans fil/i.test(nom) ? 0 : 1 });
      }
    }
  }
  return trouvees.sort((a, b) => a.rang - b.rang)[0]?.ip ?? null;
}

const APPAREILS = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Téléphone Android'], [/Macintosh/, 'Mac'], [/Windows/, 'PC']];
const nomAppareil = req => APPAREILS.find(([motif]) => motif.test(req.headers['user-agent'] ?? ''))?.[1];

const reconnaitre = cle => (cle ? reglage?.telephones.find(t => t.empreinte === empreinte(cle)) : null) ?? null;

function ajouter(req) {
  const cle = nouvelleCle();
  const t = { id: crypto.randomBytes(6).toString('hex'), nom: nomAppareil(req) ?? 'Appareil', empreinte: empreinte(cle), ajoute: Date.now(), vu: Date.now() };
  // Au-delà du maximum, celui qui n'est pas venu depuis le plus longtemps laisse sa place.
  reglage.telephones = [...reglage.telephones, t].sort((a, b) => b.vu - a.vu).slice(0, TELEPHONES_MAX);
  enregistrer();
  return cle;
}

function noterPassage(t, req) {
  if (Date.now() - t.vu < 60_000) return;
  Object.assign(t, { vu: Date.now(), nom: nomAppareil(req) ?? t.nom });
  enregistrer();
}

/** Un visiteur vient forcément de la maison : une adresse d'Internet n'a rien à faire ici. */
const deLaMaison = req => {
  const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  return privee(ip) || ip.startsWith('127.');
};

/**
 * Un visiteur du Wi-Fi a-t-il le droit d'entrer ? `null` si non, sinon { cle, retenir }.
 * `retenir` : sa clé est dans l'adresse. Il faut la lui confier, puis l'enlever de l'adresse.
 */
export function laisserEntrer(req, url) {
  if (!deLaMaison(req)) return null;
  const recue = url.searchParams.get('cle');
  const gardee = (req.headers.cookie ?? '').split(/;\s*/).find(c => c.startsWith(TEMOIN + '='))?.slice(TEMOIN.length + 1);
  for (const cle of [gardee, recue]) { // `recue` : l'icône posée sur l'écran d'accueil du téléphone contient sa clé
    const t = reconnaitre(cle);
    if (!t) continue;
    noterPassage(t, req);
    return { cle, retenir: recue !== null };
  }
  const invite = recue && invitation && Date.now() < invitation.fin && empreinte(recue) === empreinte(invitation.code);
  return invite ? { cle: ajouter(req), retenir: true } : null;
}

export const enteteTemoin = cle => `${TEMOIN}=${cle}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`;

async function ecouter(gestionnaire, port) {
  const ip = adresseLocale();
  if (!ip) throw new Error("Ce PC n'est connecté à aucun réseau Wi-Fi ou câblé.");
  const serveur = http.createServer(gestionnaire);
  await new Promise((ok, non) => serveur.once('error', non).listen(port, ip, ok));
  ecoute = { serveur, ip, port };
}

export async function demarrerSiActif(gestionnaire, port) {
  if ((await charger()).actif) await activer(gestionnaire, port);
}

export async function activer(gestionnaire, port) {
  await charger();
  probleme = null;
  if (!ecoute) {
    try {
      await ecouter(gestionnaire, port);
    } catch (e) {
      probleme = e.message;
    }
  }
  reglage.actif = true;
  enregistrer();
  return etat();
}

/** Ce téléphone ne pourra plus entrer. Les autres ne sont pas touchés. */
export async function retirer(id) {
  await charger();
  reglage.telephones = reglage.telephones.filter(t => t.id !== id);
  enregistrer();
  return etat();
}

/** Coupe l'accès : plus personne n'entre, et tous les téléphones sont oubliés. */
export async function desactiver() {
  await charger();
  ecoute?.serveur.close();
  ecoute?.serveur.closeAllConnections?.();
  ecoute = invitation = probleme = null;
  reglage = { actif: false, telephones: [] };
  enregistrer();
  return etat();
}

export const hoteWifi = () => ecoute && `${ecoute.ip}:${ecoute.port}`;

/** Pour la page des réglages, sur le PC seulement. */
export async function etat() {
  const { actif, telephones } = await charger();
  if (!ecoute) return { actif: false, voulu: actif, probleme };
  if (!invitation || invitation.fin - Date.now() < RESTE_MIN) invitation = { code: nouvelleCle(), fin: Date.now() + DUREE_CODE };
  const adresse = `${ecoute.ip}:${ecoute.port}`;
  const url = `http://${adresse}/?cle=${invitation.code}`;
  return {
    actif: true, voulu: true, adresse, url, qr: qrCode(url), probleme,
    telephones: telephones.map(({ id, nom, ajoute, vu }) => ({ id, nom, ajoute, vu })).sort((a, b) => b.vu - a.vu),
  };
}
