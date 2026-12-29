/** Captures d'écran : lire l'image, puis y trouver le nom du vendeur, et lui seul. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { comprendre, nettoyerNom } from '../serveur/lib/capture.js';
import { arreter, lireTextes } from '../serveur/lib/lecteur.js';
import { captureDeTest, logosDeTest } from './outils.js';

after(arreter);

/** De vraies captures (TikTok, Weidian, Taobao, messages), telles que le lecteur les a lues. */
const captures = JSON.parse(await readFile(new URL('captures.json', import.meta.url), 'utf8'))
  .map(c => ({ ...c, lignes: c.lignes.map(([texte, sur, x, y, l, h]) => ({ texte, sur, x, y, l, h })) }));

test('Seul le nom du vendeur est retenu, jamais un autre texte de l’image', () => {
  assert.ok(captures.length > 10);
  for (const { quoi, nom, lignes } of captures) {
    const r = comprendre(lignes);
    assert.equal(r.nom, nom, quoi);
    const [principal, ...autres] = r.choix.filter(c => c.principal);
    assert.equal(autres.length, 0, quoi);
    assert.equal(principal?.nom ?? null, nom, quoi);
  }
});

test('Le nom est à sa place sur l’image, et les autres textes restent à portée de doigt', () => {
  const { lignes } = captures.find(c => c.quoi === 'TikTok, boutique Taobao');
  const { choix } = comprendre(lignes);
  const { x, y, l, h } = lignes.find(ligne => ligne.texte.includes('青木清仓店'));
  assert.deepEqual(choix.find(c => c.principal).zone, { x, y, l, h });
  assert.ok(choix.length > 10);
  assert.ok(choix.every(c => c.nom.length >= 2 && /\p{L}/u.test(c.nom)), 'pas de prix ni d’icônes à toucher');
});

test('Les titres des articles visibles aident à retrouver la boutique', () => {
  const { nom, titres } = comprendre(captures.find(c => c.quoi === 'TikTok, boutique Taobao').lignes);
  assert.ok(titres.some(t => /nordwind/i.test(t)));
  assert.ok(titres.length <= 4 && !titres.some(t => t.includes(nom) || /[¥￥]/.test(t)));
});

test('Une image sans vendeur ne donne pas un nom au hasard', () => {
  assert.deepEqual(comprendre([]), { nom: null, choix: [], titres: [] });
  const ligne = (texte, y, h = 30) => ({ texte, sur: 0.98, x: 40, y, l: 300, h });
  assert.equal(comprendre([ligne('¥285', 100), ligne('加入购物车', 200), ligne('立即购买', 300), ligne('包邮 7天无理由退货', 400), ligne('Add to cart', 500)]).nom, null);
});

test('Le nom est débarrassé de ce qui l’entoure', () => {
  for (const [lu, nom] of [
    ['青木清仓店 ›', '青木清仓店'],
    ['1. 青木清仓店', '青木清仓店'],
    ['KZ的店 ❖', 'KZ的店'],
    ['A白狐服饰精品店Λ', 'A白狐服饰精品店'], // un emoji lu comme une lettre grecque
    ['WE22潮牌服饰·3小时前来过', 'WE22潮牌服饰'],
    ['城市节奏life...', '城市节奏life'],
    ['青木Studio（唯一店…', '青木Studio'],
    ['小螃蟹 club（本店唯一）', '小螃蟹 club（本店唯一）'],
    ['【原创潮牌', '原创潮牌'],
    ['JOJO’S LIFE', 'JOJO’S LIFE'],
  ]) assert.equal(nettoyerNom(lu), nom, lu);
});

test('Un nom lu en deux morceaux est recollé, sans prendre ce qui est à côté', () => {
  const ligne = (texte, x, l) => ({ texte, sur: 0.99, x, y: 100, l, h: 50 });
  const repere = { texte: '回头率39% 关注数1518', sur: 0.99, x: 100, y: 170, l: 400, h: 40 };
  const r = comprendre([ligne('STORE', 218, 150), ligne('FOX', 100, 100), ligne('4小时前登录', 385, 200), ligne('Follow', 600, 120), repere]);
  assert.equal(r.nom, 'FOX STORE');
  assert.deepEqual(r.choix.find(c => c.principal).zone, { x: 100, y: 100, l: 268, h: 50 });
  assert.equal(comprendre([ligne('FOX', 100, 100), ligne('STORE', 400, 150), repere]).nom, 'FOX', 'trop loin : ce n’est pas la suite');
});

test('Un logo reconnu par le lecteur n’est ni le nom, ni un morceau du nom, ni un texte à toucher', () => {
  const ligne = (texte, x, l, plus) => ({ texte, sur: 0.99, x, y: 100, l, h: 50, ...plus });
  const r = comprendre([ligne('淘', 40, 50, { logo: true }), ligne('月光made', 92, 200)]);
  assert.equal(r.nom, '月光made');
  assert.deepEqual(r.choix.map(c => c.nom), ['月光made']);
  assert.equal(comprendre([ligne('淘宝', 0, 98), ligne('FOX', 100, 100), ligne('STORE', 218, 150)]).nom, 'FOX STORE', 'même quand sa couleur ne l’a pas trahi');
  assert.equal(comprendre([ligne('Rick', 0, 98, { encre: [255, 90, 0] }), ligne('仓库', 100, 100, { encre: [20, 20, 20] })]).nom, '仓库', 'deux couleurs : deux textes');
});

test('Un texte découpé tout seul est le nom, même s’il contient un mot des applis', () => {
  const seule = texte => comprendre([{ texte, sur: 0.99, x: 20, y: 20, l: 300, h: 40 }]).nom;
  assert.equal(seule('口碑服饰'), '口碑服饰');
  assert.equal(seule('回头客'), '回头客');
  for (const texte of ['加入购物车', '¥285', '淘宝', '1.2万']) assert.equal(seule(texte), null, texte);
});

test('Un nom trop long pour l’écran est signalé comme coupé', () => {
  const principal = texte => comprendre([{ texte, sur: 0.99, x: 20, y: 20, l: 300, h: 40 }]).choix.find(c => c.principal);
  assert.equal(principal('城市节奏life男装工作...').coupe, true);
  assert.equal(principal('城市节奏life').coupe, false);
  assert.equal(principal('青木Studio（唯一店...').coupe, false, 'coupé dans la parenthèse : le nom est entier');
});

test('Le logo collé au nom n’est jamais lu avec lui, et aucun vrai caractère n’est pris pour un logo', { timeout: 60_000 }, async () => {
  const images = await logosDeTest();
  assert.ok(images.length > 15);
  for (const { quoi, nom, ...image } of images) assert.equal(comprendre(await lireTextes(image)).nom, nom, quoi);
});

test('Le lecteur lit une vraie image, plusieurs fois de suite', { timeout: 60_000 }, async () => {
  const lues = await Promise.all([1, 2].map(async () => lireTextes(await captureDeTest())));
  for (const lignes of lues) assert.equal(comprendre(lignes).nom, '青木清仓店');
  arreter();
  assert.equal(comprendre(await lireTextes(await captureDeTest())).nom, '青木清仓店', 'il redémarre après une pause');
});
