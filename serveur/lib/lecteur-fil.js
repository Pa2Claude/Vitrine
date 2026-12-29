/**
 * Lit les textes d'une image, dans un fil à part pour que le site reste disponible pendant ce temps.
 * Deux modèles PaddleOCR se suivent : le premier repère les lignes de texte, le second les déchiffre une par une.
 * Tout se passe sur ce PC : ce fichier n'ouvre aucune connexion.
 */
import { parentPort } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import { formeSimple } from './ecritures.js';
import { LOGO } from './noms.js';

const DOSSIER = new URL('../lecteur/', import.meta.url);
const MOTEUR = new URL('ort-wasm-simd-threaded.mjs', DOSSIER).href;
const FILS = Math.max(1, Math.min(4, os.availableParallelism() >> 1));

/** Le repérage travaille sur une image réduite : au-delà, il est plus lent et prend plus de mémoire sans mieux lire. */
const POINTS_MAX = 1_000_000;
const HAUTEUR_LIGNE = 48;
/** Réglages donnés avec le modèle de repérage. */
const SEUIL_POINT = 0.2;
const SEUIL_LIGNE = 0.45;
const MARGE = 1.4;
const MOYENNE = [0.485, 0.456, 0.406];
const ECART = [0.229, 0.224, 0.225];

// Le moteur est prévu pour un navigateur : pour travailler sur plusieurs cœurs, il veut « télécharger » son propre
// fichier, ce que Node.js refuse pour un fichier du disque. On lui rend directement son adresse. Ce fil ne sert qu'à ça.
globalThis.fetch = async () => new Response();
URL.createObjectURL = () => MOTEUR;

async function charger() {
  const ort = await import(new URL('ort.wasm.min.mjs', DOSSIER).href);
  const [wasm, reperer, lire, caracteres] = await Promise.all(
    ['ort-wasm-simd-threaded.wasm', 'reperer.onnx', 'lire.onnx', 'caracteres.txt'].map(f => readFile(new URL(f, DOSSIER))));
  Object.assign(ort.env.wasm, { numThreads: FILS, wasmBinary: wasm, wasmPaths: { mjs: MOTEUR } });
  const executer = async modele => {
    const session = await ort.InferenceSession.create(modele);
    return async (valeurs, forme) => {
      const sortie = (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', valeurs, forme) }))[session.outputNames[0]];
      return { valeurs: sortie.data, forme: sortie.dims };
    };
  };
  // Le modèle répond par un numéro : 0 veut dire « rien ici », puis viennent les caractères, et l'espace en dernier.
  const table = ['', ...caracteres.toString('utf8').split('\n'), ' '];
  const numeros = new Map(table.map((c, n) => [c, n]));
  const simples = new Map(table.flatMap((c, n) => (numeros.has(formeSimple(c)) ? [[n, numeros.get(formeSimple(c))]] : [])));
  return { reperer: await executer(reperer), dechiffrer: await executer(lire), caracteres: table, simples };
}

// ---------------------------------------------------------------- Pixels

/** Ajoute à `somme` la couleur au point (x, y), en mélangeant les quatre pixels voisins. */
function prelever({ pixels, l, h }, x, y, somme) {
  x = Math.min(l - 1, Math.max(0, x));
  y = Math.min(h - 1, Math.max(0, y));
  const x0 = x | 0, y0 = y | 0, x1 = Math.min(l - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  const a = (y0 * l + x0) * 3, b = (y0 * l + x1) * 3, c = (y1 * l + x0) * 3, d = (y1 * l + x1) * 3;
  for (let k = 0; k < 3; k++) {
    somme[k] += (pixels[a + k] * (1 - fx) + pixels[b + k] * fx) * (1 - fy) + (pixels[c + k] * (1 - fx) + pixels[d + k] * fx) * fy;
  }
}

/**
 * Remplit un tableau de `L` × `H` points. `ou(x, y)` dit quel endroit de l'image regarder ; chaque point est la
 * moyenne de `n` × `n` prélèvements. Les modèles veulent les couleurs dans l'ordre bleu, vert, rouge.
 */
function extraire(image, L, H, n, ou, ajuster) {
  const valeurs = new Float32Array(3 * L * H);
  const somme = [0, 0, 0];
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < L; x++, i++) {
      somme[0] = somme[1] = somme[2] = 0;
      for (let a = 0; a < n; a++) {
        for (let b = 0; b < n; b++) {
          const [px, py] = ou(x + (b + 0.5) / n, y + (a + 0.5) / n);
          prelever(image, px - 0.5, py - 0.5, somme);
        }
      }
      for (let k = 0; k < 3; k++) valeurs[k * L * H + i] = ajuster(somme[2 - k] / (n * n) / 255, k);
    }
  }
  return valeurs;
}

// ---------------------------------------------------------------- Repérage

/** Contour convexe d'un nuage de points. */
function contour(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cote = suite => {
    const pile = [];
    for (const q of suite) {
      while (pile.length > 1) {
        const [a, b] = pile.slice(-2);
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        pile.pop();
      }
      pile.push(q);
    }
    return pile.slice(0, -1);
  };
  return [...cote(points), ...cote([...points].reverse())];
}

/** Plus petit rectangle qui contient tous les points, même penché : { x, y } au centre, { l, h }, (ux, uy) = sens de lecture. */
function rectangle(points) {
  const c = contour(points);
  if (c.length < 3) return null;
  let mieux = null;
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!d) continue;
    const ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of c) {
      const u = x * ux + y * uy, v = y * ux - x * uy;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const aire = (u1 - u0) * (v1 - v0);
    if (mieux && aire >= mieux.aire) continue;
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    mieux = { aire, x: u * ux - v * uy, y: u * uy + v * ux, l: u1 - u0, h: v1 - v0, ux, uy };
  }
  let { x, y, l, h, ux, uy } = mieux;
  if (Math.abs(uy) > Math.abs(ux)) { [l, h] = [h, l]; [ux, uy] = [uy, -ux]; }
  if (ux < 0) { ux = -ux; uy = -uy; }
  return { x, y, l, h, ux, uy };
}

/** Le modèle a noté chaque point de 0 à 1 : on regroupe les points voisins bien notés, un groupe par ligne de texte. */
function grouper(notes, L, H) {
  const vus = new Uint8Array(L * H);
  const pile = new Int32Array(L * H);
  const lignes = [];
  for (let depart = 0; depart < L * H; depart++) {
    if (vus[depart] || notes[depart] <= SEUIL_POINT) continue;
    const bords = [];
    let n = 1;
    pile[0] = depart;
    vus[depart] = 1;
    while (n) {
      const p = pile[--n], x = p % L, y = (p / L) | 0;
      let auBord = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy, q = Y * L + X;
          if (X < 0 || Y < 0 || X >= L || Y >= H || notes[q] <= SEUIL_POINT) auBord = true;
          else if (!vus[q]) { vus[q] = 1; pile[n++] = q; }
        }
      }
      if (auBord) bords.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
    }
    const r = rectangle(bords);
    if (!r || Math.min(r.l, r.h) < 3 || noteMoyenne(notes, L, H, r) < SEUIL_LIGNE) continue;
    // Le modèle repère le cœur du texte : on élargit un peu pour ne pas couper les caractères.
    const marge = r.l * r.h * MARGE / (r.l + r.h);
    lignes.push({ ...r, l: r.l + marge, h: r.h + marge });
  }
  return lignes;
}

function noteMoyenne(notes, L, H, r) {
  const rx = (Math.abs(r.ux) * r.l + Math.abs(r.uy) * r.h) / 2, ry = (Math.abs(r.uy) * r.l + Math.abs(r.ux) * r.h) / 2;
  let somme = 0, n = 0;
  for (let y = Math.max(0, Math.floor(r.y - ry)); y < Math.min(H, r.y + ry); y++) {
    for (let x = Math.max(0, Math.floor(r.x - rx)); x < Math.min(L, r.x + rx); x++) {
      const dx = x + 0.5 - r.x, dy = y + 0.5 - r.y;
      if (Math.abs(dx * r.ux + dy * r.uy) > r.l / 2 || Math.abs(dy * r.ux - dx * r.uy) > r.h / 2) continue;
      somme += notes[y * L + x];
      n++;
    }
  }
  return n ? somme / n : 0;
}

async function repererLignes({ reperer }, image) {
  const echelle = Math.min(1, Math.sqrt(POINTS_MAX / (image.l * image.h)));
  const [L, H] = [image.l, image.h].map(v => Math.max(32, Math.round(v * echelle / 32) * 32));
  const px = image.l / L, py = image.h / H;
  const valeurs = extraire(image, L, H, Math.max(1, Math.round(px)), (x, y) => [x * px, y * py], (v, k) => (v - MOYENNE[k]) / ECART[k]);
  const notes = await reperer(valeurs, [1, 3, H, L]);
  return grouper(notes.valeurs, L, H).map(r => {
    // Retour aux dimensions de l'image d'origine.
    const lx = r.ux * px, ly = r.uy * py, longueur = Math.hypot(lx, ly);
    return { x: r.x * px, y: r.y * py, l: r.l * longueur, h: r.h * Math.hypot(r.uy * px, r.ux * py), ux: lx / longueur, uy: ly / longueur };
  });
}

/** Redresse une ligne : l'endroit de l'image qui correspond à un point d'un ruban de `L` × `H` points. */
function dansLigne(r, L, H) {
  const pasX = r.l / L, pasY = r.h / H;
  return (x, y) => {
    const u = x * pasX - r.l / 2, v = y * pasY - r.h / 2;
    return [r.x + u * r.ux - v * r.uy, r.y + u * r.uy + v * r.ux];
  };
}

// ---------------------------------------------------------------- Logos
//
// Devant un nom, Taobao et les autres collent souvent leur logo : « 淘 » en blanc sur un carré orange. Le modèle le lit
// comme un caractère du nom. Un logo se reconnaît à sa couleur : c'est un petit bloc plein, ou une autre encre que le reste.

const RANGS = 32;
/** Écart, sur 255, en dessous duquel deux points sont de la même couleur. */
const PROCHE = 46;

/** La ligne remise droite, en petit : ses couleurs, point par point. */
function ruban(image, r) {
  const L = Math.max(8, Math.min(1600, Math.round(RANGS * r.l / r.h)));
  const N = L * RANGS;
  const v = extraire(image, L, RANGS, Math.max(1, Math.round(r.h / RANGS)), dansLigne(r, L, RANGS), x => x * 255);
  return {
    L,
    couleur: p => [v[p], v[p + N], v[p + 2 * N]],
    ecart: (p, c) => Math.max(Math.abs(v[p] - c[0]), Math.abs(v[p + N] - c[1]), Math.abs(v[p + 2 * N] - c[2])),
  };
}

const ecartCouleurs = (a, b) => Math.max(...a.map((x, k) => Math.abs(x - b[k])));
const vivacite = c => Math.max(...c) - Math.min(...c);
/** La teinte, sans tenir compte de ce qui est clair ou foncé. */
const teinte = c => c.map(v => v - (c[0] + c[1] + c[2]) / 3);
/** `c` est-elle entre `a` et `b` ? C'est le cas du bord flou d'un caractère, entre son encre et le fond. */
function melange(c, a, b) {
  const d = b.map((v, k) => v - a[k]);
  const t = Math.min(1, Math.max(0, d.reduce((s, v, k) => s + v * (c[k] - a[k]), 0) / (d.reduce((s, v) => s + v * v, 0) || 1)));
  return ecartCouleurs(c, a.map((v, k) => v + t * d[k])) < 36;
}

/** Les couleurs les plus présentes parmi des points : { c, part }, la plus fréquente d'abord. */
function dominantes({ couleur }, points) {
  const cases = new Map();
  for (const p of points) {
    const c = couleur(p);
    const cle = (c[0] >> 5) << 6 | (c[1] >> 5) << 3 | c[2] >> 5;
    const g = cases.get(cle) ?? { n: 0, s: [0, 0, 0] };
    g.n++;
    for (let k = 0; k < 3; k++) g.s[k] += c[k];
    cases.set(cle, g);
  }
  return [...cases.values()].sort((a, b) => b.n - a.n).slice(0, 5).map(({ n, s }) => ({ c: s.map(x => x / n), part: n / points.length }));
}

function* rectanglePoints(L, x0, x1, y0 = 0, y1 = RANGS - 1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) yield y * L + x;
}

/** Les groupes de colonnes écrites sur un fond uni, chacun avec sa hauteur et la couleur de son encre. `null` : le fond n'est pas uni. */
function groupes(rub) {
  const { L, couleur, ecart } = rub;
  // Le fond se voit au-dessus et au-dessous des caractères.
  const tous = [...rectanglePoints(L, 0, L - 1)];
  const bords = [...rectanglePoints(L, 0, L - 1, 0, 1), ...rectanglePoints(L, 0, L - 1, RANGS - 2, RANGS - 1)];
  const [fond] = dominantes(rub, bords);
  const part = points => points.filter(p => ecart(p, fond.c) <= PROCHE).length / points.length;
  if (part(bords) < 0.55 || part(tous) < 0.25) return null;
  const liste = [];
  for (let x = 0, vides = 9; x < L; x++) {
    let ecrit = false;
    for (let y = 0; y < RANGS; y++) {
      const p = y * L + x, e = ecart(p, fond.c);
      if (e <= PROCHE) continue;
      if (!ecrit && vides >= 1) liste.push({ x0: x, x1: x, points: [] });
      ecrit = true;
      liste.at(-1).x1 = x;
      liste.at(-1).points.push([e, p]);
    }
    vides = ecrit ? 0 : vides + 1;
  }
  // Au bord des caractères, l'encre se mélange au fond : seuls les points les plus francs donnent sa vraie couleur.
  return liste.filter(g => g.points.length > 5).map(({ x0, x1, points }) => {
    const moyenne = liste => [0, 1, 2].map(k => liste.reduce((s, [, p]) => s + couleur(p)[k], 0) / liste.length);
    const francs = points.sort((a, b) => b[0] - a[0]).slice(0, Math.ceil(points.length * 0.35));
    return { x0, x1, fond: fond.c, points: points.map(([, p]) => p), c: moyenne(francs), teinte: teinte(moyenne(points)) };
  });
}

/** Le rectangle rempli d'une même couleur `c` entre deux colonnes : sa forme, et à quel point il est plein, au total et sur son tour. */
function remplissage({ L, ecart }, x0, x1, c, tolerance = PROCHE) {
  const plein = (a, b, y0, y1) => {
    let n = 0;
    for (const p of rectanglePoints(L, a, b, y0, y1)) if (ecart(p, c) <= tolerance) n++;
    return n / ((b - a + 1) * (y1 - y0 + 1));
  };
  const rangs = Array.from({ length: RANGS }, (_, y) => plein(x0, x1, y, y));
  const y0 = rangs.findIndex(v => v >= 0.3), y1 = rangs.findLastIndex(v => v >= 0.3);
  const l = x1 - x0 + 1, h = y1 - y0 + 1;
  if (y0 < 0 || h < 0.42 * RANGS || l < 0.6 * h) return null;
  const d = Math.max(1, Math.round(0.1 * h));
  const colonne = x => Math.max(plein(x - 1, x - 1, y0, y1), plein(x, x, y0, y1), plein(x + 1, x + 1, y0, y1));
  const rang = y => Math.max(plein(x0, x1, y - 1, y - 1), plein(x0, x1, y, y));
  return { l, h, total: plein(x0, x1, y0, y1), tour: Math.min(colonne(x0 + d), colonne(x1 - d), rang(y0 + d), rang(y1 - d + 1)) };
}

/** Un petit bloc de couleur à une extrémité (`sens` : 1 au début, -1 à la fin). Rend l'endroit où couper (`ou`) et si c'est certain (`sur`), ou `null`. */
function blocAuBord(rub, liste, sens) {
  const { L } = rub;
  if (liste) {
    // Sur un fond uni, le bloc est le premier groupe de la ligne.
    const suite = sens > 0 ? liste : [...liste].reverse();
    const [g, voisin] = suite;
    if (!voisin || g.x1 - g.x0 > 4.6 * RANGS) return null;
    const reste = suite.slice(1);
    const [{ c }] = dominantes(rub, g.points);
    const autreCouleur = reste.every(x => ecartCouleurs(x.c, c) > 60 && !melange(c, g.fond, x.c));
    const encre = autreCouleur ? c : g.c;
    const f = remplissage(rub, g.x0, g.x1, encre, Math.min(PROCHE, 0.5 * ecartCouleurs(encre, g.fond)));
    if (!f || f.l > 4.6 * f.h) return null;
    if (f.total < 0.5 || f.tour < (autreCouleur ? 0.55 : 0.8)) return null;
    // De la même encre que le nom, un carré peut être un vrai caractère : 国, 回 ou 日 ont aussi un contour.
    return { ou: sens > 0 ? (g.x1 + voisin.x0 + 1) / 2 : (g.x0 + voisin.x1 + 1) / 2, sur: autreCouleur || (f.l > 1.45 * f.h && f.total >= 0.55) };
  }
  // Sur une photo : seulement une couleur vive, qu'on ne retrouve pas dans la suite de la ligne.
  if (L < 1.6 * RANGS) return null;
  const miroir = (a, b) => (sens > 0 ? [a, b] : [L - 1 - b, L - 1 - a]);
  for (const { c, part } of dominantes(rub, [...rectanglePoints(L, ...miroir(3, RANGS))])) {
    if (part < 0.15 || vivacite(c) < 90) continue;
    const colonnes = Array.from({ length: L }, (_, x) => {
      let n = 0;
      for (const p of rectanglePoints(L, ...miroir(x, x))) if (rub.ecart(p, c) <= PROCHE) n++;
      return n / RANGS;
    });
    const x0 = colonnes.findIndex(v => v >= 0.3);
    if (x0 < 0 || x0 > 0.6 * RANGS) continue;
    let x1 = x0;
    for (let x = x0, vides = 0; x < L && vides < 3; x++) {
      if (colonnes[x] >= 0.15) { x1 = x; vides = 0; } else vides++;
    }
    if (L - x1 < 0.8 * RANGS || colonnes.slice(x1 + 2).reduce((s, v) => s + v, 0) > 0.05 * (L - x1)) continue;
    const f = remplissage(rub, ...miroir(x0, x1), c);
    if (f && f.l <= 4.6 * f.h && f.total >= 0.5 && f.tour >= 0.6) return { ou: sens > 0 ? x1 + 2 : L - x1 - 2, sur: true };
  }
  return null;
}

/** Des caractères d'une autre couleur que le reste, à une extrémité. Ce peut être des mots mis en valeur : jamais certain. */
function autreEncreAuBord(liste, sens) {
  const suite = sens > 0 ? liste : [...liste].reverse();
  const autre = g => ecartCouleurs(g.c, suite[0].c) > 80 || ecartCouleurs(g.teinte, suite[0].teinte) > 45;
  const n = suite.findIndex(autre);
  if (n < 1) return null;
  const reste = suite.slice(n);
  if (!reste.every(autre)) return null;
  const largeur = sens > 0 ? suite[n - 1].x1 - suite[0].x0 : suite[0].x1 - suite[n - 1].x0;
  if (largeur > 3.4 * RANGS) return null;
  return { ou: sens > 0 ? (suite[n - 1].x1 + reste[0].x0 + 1) / 2 : (suite[n - 1].x0 + reste[0].x1 + 1) / 2, sur: false };
}

/** Le morceau d'une ligne entre `de` et `a`, comptés sur `L`. */
const couper = (r, L, de, a) => {
  const decalage = ((de + a) / 2 / L - 0.5) * r.l;
  return { ...r, x: r.x + decalage * r.ux, y: r.y + decalage * r.uy, l: r.l * (a - de) / L };
};

/** Lit une ligne sans mélanger le nom et les logos collés à lui. Un logo donne une ligne à part, marquée `logo`. */
async function lireSansLogos(outils, image, r) {
  const lues = [];
  const ajouter = (ou, { texte, sur }, plus) => {
    if (texte) lues.push({ texte, sur: Math.round(sur * 100) / 100, x: Math.round(ou.x - ou.l / 2), y: Math.round(ou.y - ou.h / 2), l: Math.round(ou.l), h: Math.round(ou.h), ...plus });
  };
  let encre;
  chercher: for (let essai = 0; essai < 4; essai++) {
    const rub = ruban(image, r);
    const { L } = rub;
    const liste = groupes(rub);
    encre = liste?.length ? [2, 1, 0].map(k => Math.round(liste.reduce((s, g) => s + g.c[k] * (g.x1 - g.x0 + 1), 0) / liste.reduce((s, g) => s + g.x1 - g.x0 + 1, 0))) : undefined;
    for (const sens of [1, -1]) {
      const coupe = blocAuBord(rub, liste, sens) ?? (liste?.length > 1 ? autreEncreAuBord(liste, sens) : null);
      if (!coupe) continue;
      const { ou } = coupe;
      const bout = sens > 0 ? couper(r, L, 0, ou) : couper(r, L, ou, L);
      const lue = await dechiffrerLigne(outils, image, bout);
      if (!coupe.sur && !LOGO.test(lue.texte)) continue; // un vrai caractère, ou des mots en couleur : la ligne reste entière
      ajouter(bout, lue, { logo: true });
      r = sens > 0 ? couper(r, L, ou, L) : couper(r, L, 0, ou);
      continue chercher;
    }
    break;
  }
  ajouter(r, await dechiffrerLigne(outils, image, r), encre && { encre });
  return lues;
}

// ---------------------------------------------------------------- Déchiffrage

/** En dessous, le modèle n'hésite pas : le caractère est vraiment écrit sous sa forme traditionnelle. */
const HESITE = 0.02;

async function dechiffrerLigne({ dechiffrer, caracteres, simples }, image, r) {
  const L = Math.max(16, Math.min(2400, Math.ceil(HAUTEUR_LIGNE * r.l / r.h / 8) * 8));
  const valeurs = extraire(image, L, HAUTEUR_LIGNE, Math.max(1, Math.round(r.h / HAUTEUR_LIGNE)), dansLigne(r, L, HAUTEUR_LIGNE), v => v * 2 - 1);
  const { valeurs: notes, forme: [, colonnes, classes] } = await dechiffrer(valeurs, [1, 3, HAUTEUR_LIGNE, L]);
  const lus = [];
  let somme = 0, precedent = 0;
  for (let i = 0; i < colonnes; i++) {
    let numero = 0, note = -1;
    for (let c = 0, p = i * classes; c < classes; c++, p++) if (notes[p] > note) { note = notes[p]; numero = c; }
    if (numero && numero !== precedent) {
      const simple = simples.get(numero);
      lus.push({ c: caracteres[numero], simple: simple && caracteres[simple], doute: simple ? notes[i * classes + simple] : 0 });
      somme += note;
    }
    precedent = numero;
  }
  // 橱 et 櫥 se ressemblent beaucoup. Quand le modèle hésite, c'est la forme simplifiée, celle des vendeurs de Chine, sauf si le reste du nom est traditionnel.
  const traditionnel = lus.some(x => x.simple && x.doute < HESITE);
  const texte = lus.map(x => (x.simple && x.doute >= HESITE && !traditionnel ? x.simple : x.c)).join('');
  return { texte: texte.trim(), sur: lus.length ? somme / lus.length : 0 };
}

async function lire(outils, image) {
  const lignes = [];
  for (const r of await repererLignes(outils, image)) lignes.push(...await lireSansLogos(outils, image, r));
  return lignes.sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2 || a.x - b.x);
}

const outils = charger();
outils.catch(() => {}); // l'erreur est donnée à la première demande
parentPort.on('message', async ({ l, h, pixels }) => {
  try {
    parentPort.postMessage({ lignes: await lire(await outils, { l, h, pixels }) });
  } catch (e) {
    parentPort.postMessage({ erreur: e.message });
  }
});
