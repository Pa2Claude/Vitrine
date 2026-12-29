/** Relit les QR codes avec un décodeur écrit à part, d'après la norme : c'est ce que verrait l'iPhone. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { qrCode } from '../serveur/lib/qrcode.js';

// Niveau de correction M : version → [octets de correction par bloc, nombre de blocs, octets de données par bloc]
const BLOCS = { 1: [10, 1, 16], 2: [16, 1, 28], 3: [26, 1, 44], 4: [18, 2, 32], 5: [24, 2, 43], 6: [16, 4, 27] };

const PUISSANCES = [];
for (let i = 0, x = 1; i < 255; i++) { PUISSANCES.push(x); x <<= 1; if (x > 255) x ^= 0x11d; }
const LOG = new Map(PUISSANCES.map((v, i) => [v, i]));
const produit = (a, b) => (a && b ? PUISSANCES[(LOG.get(a) + LOG.get(b)) % 255] : 0);

const MASQUES = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

function lire(lignes) {
  const n = lignes.length;
  const version = (n - 17) / 4;
  const noir = (x, y) => Number(lignes[y][x]);

  const places = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]];
  const format = places.reduce((v, [x, y]) => (v << 1) | noir(x, y), 0) ^ 0x5412;
  assert.equal(format >> 13, 0, 'niveau de correction M');
  const masque = MASQUES[(format >> 10) & 7];

  const dessin = (x, y) => (x < 9 && y < 9) || (x >= n - 8 && y < 9) || (x < 9 && y >= n - 8) || x === 6 || y === 6
    || (version > 1 && Math.abs(x - (n - 7)) <= 2 && Math.abs(y - (n - 7)) <= 2);
  const bits = [];
  for (let droite = n - 1; droite >= 1; droite -= 2) {
    if (droite === 6) droite = 5;
    const monte = ((droite + 1) & 2) === 0;
    for (let i = 0; i < n; i++) {
      const y = monte ? n - 1 - i : i;
      for (const x of [droite, droite - 1]) if (!dessin(x, y)) bits.push(noir(x, y) ^ (masque(x, y) === 0 ? 1 : 0));
    }
  }

  const [correction, blocs, donnees] = BLOCS[version];
  const octets = Array.from({ length: blocs * (donnees + correction) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  const separes = Array.from({ length: blocs }, (_, b) => octets.filter((_, i) => i % blocs === b));
  for (const bloc of separes) {
    for (let i = 0; i < correction; i++) {
      assert.equal(bloc.reduce((s, o) => produit(s, PUISSANCES[i]) ^ o, 0), 0, 'correction d’erreurs exacte');
    }
  }
  const suite = separes.flatMap(b => b.slice(0, donnees)).map(o => o.toString(2).padStart(8, '0')).join('');
  assert.equal(suite.slice(0, 4), '0100', 'texte écrit octet par octet');
  const longueur = parseInt(suite.slice(4, 12), 2);
  return Buffer.from(Array.from({ length: longueur }, (_, i) => parseInt(suite.slice(12 + i * 8, 20 + i * 8), 2))).toString('utf8');
}

for (const texte of [
  'http://192.168.1.42:8750/?cle=Zk3_xY-8aQ0rTbN1',
  'http://10.0.0.5:8750/?cle=AAAAAAAAAAAAAAAA',
  'http://192.168.100.200:8760/?cle=0123456789abcdef',
  'http://a/', 'x'.repeat(84), 'y'.repeat(100),
]) {
  test(`QR code de ${texte.length} caractères`, () => assert.equal(lire(qrCode(texte)), texte));
}
