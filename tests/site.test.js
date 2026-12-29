/** Les calculs du site : bouton Kakobuy, taxes, titres, options, filtres. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chezKakobuy } from '../site/js/kakobuy.js';
import { gloseComplete, gloseFiable, motsFrancais, titreDeSecours } from '../site/js/glose.js';
import { epurer, remplacerMarques, separerMarque } from '../site/js/marques.js';
import { nomAxe, valeurFrancaise } from '../site/js/options.js';
import { estimerTaxes } from '../site/js/taxes.js';
import { lireMarques, rayonsDeMarque } from '../site/js/rayons.js';
import { compterTypes, filtrer, SANS_MARQUE } from '../site/js/tri.js';
import { typeArticle } from '../site/js/types.js';
import { vignette } from '../site/js/images.js';

globalThis.IntersectionObserver = class {}; // le navigateur l'a, Node.js non
const { trier } = await import('../site/js/vendeurs.js');

const ACCUEIL = 'https://www.kakobuy.com/';
const weidian = { plateforme: 'weidian', id: '7800000000' };
const taobao = { plateforme: 'taobao', id: '800000000000' };
const jeton = { plateforme: 'taobao', id: '0000aBcDeFgHiJkLmN' };

test('Kakobuy : le lien d’origine est copié et l’accueil s’ouvre', () => {
  assert.deepEqual(chezKakobuy(weidian, { bloque: true }), { copie: 'https://weidian.com/item.html?itemID=7800000000', nature: 'lien', direct: false, url: ACCUEIL });
  assert.equal(chezKakobuy(taobao).copie, 'https://item.taobao.com/item.htm?id=800000000000');
  assert.equal(chezKakobuy(taobao).url, ACCUEIL, 'dans le doute, on ouvre l’accueil, qui marche toujours');
  const boutique = chezKakobuy({ type: 'boutique', plateforme: 'weidian', id: '1700000000' }, { bloque: false });
  assert.deepEqual([boutique.copie, boutique.url], ['https://weidian.com/?userid=1700000000', ACCUEIL]);
});

test('Kakobuy : si ses fiches s’ouvrent, le lien est déjà dans l’adresse', () => {
  const k = chezKakobuy(weidian, { bloque: false });
  assert.equal(k.direct, true);
  assert.equal(k.url, ACCUEIL + 'item/details?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D7800000000');
  assert.equal(k.copie, 'https://weidian.com/item.html?itemID=7800000000', 'copié quand même, au cas où');
});

test('Kakobuy : quand Taobao cache le lien, le nom chinois est copié', () => {
  assert.deepEqual(chezKakobuy({ ...jeton, titre: { zh: '破洞牛仔裤', en: 'Ripped Jeans' } }, { bloque: false }), { copie: '破洞牛仔裤', nature: 'nom', direct: false, url: ACCUEIL });
  assert.equal(chezKakobuy({ ...jeton, titre: { zh: '', en: 'Ripped Jeans' } }).copie, 'Ripped Jeans');
});

test('Kakobuy est le seul agent d’achat montré par le site', async () => {
  const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../site');
  // liens.js est à part : il reconnaît les liens d'autres agents que tu pourrais coller.
  const fichiers = (await readdir(site, { recursive: true })).filter(f => /\.(?:js|html|css|svg)$/.test(f) && path.basename(f) !== 'liens.js');
  assert.ok(fichiers.length > 20);
  for (const f of fichiers) assert.doesNotMatch(await readFile(path.join(site, f), 'utf8'), /cssbuy|oopbuy|usfans|fishgoo|superbuy|acbuy/i, f);
});

test('Taxes : forfaits jusqu’à 150 €, droits inconnus au-dessus', () => {
  assert.deepEqual(estimerTaxes(100, 2), { droits: 6, frais: 4, tva: 106 * 0.2 });
  assert.equal(estimerTaxes(150, 1).droits, 3);
  assert.deepEqual(estimerTaxes(200, 1), { droits: null, frais: 2, tva: 40 });
  assert.deepEqual(estimerTaxes(0, 0), { droits: 0, frais: 0, tva: 0 });
});

test('Titres français', () => {
  assert.equal(titreDeSecours('Acne Studios 25ss 破洞牛仔裤'), 'Acne Studios 25ss · Jean · troué');
  assert.equal(titreDeSecours('深灰拉链（AB）客户定制'), 'Zip · gris foncé · sur commande');
  assert.equal(titreDeSecours('你好'), null);
  assert.equal(gloseFiable('Acne Studios 25ss 破洞牛仔裤'), true);
  assert.equal(gloseFiable('Washed Jeans'), false);
  assert.equal(titreDeSecours('星空长牛仔'), 'Jean');
  assert.equal(titreDeSecours('INS风宽松卫衣'), 'Sweat · ample');
  assert.equal(titreDeSecours('KB花灰休闲裤'), 'KB · Pantalon décontracté · gris chiné');
  assert.equal(gloseComplete('超重纯白长牛仔'), true);
  assert.equal(gloseComplete('蓬蓬牛仔'), false);
  assert.equal(gloseComplete('复古花朵刺绣圆领宽松休闲卫衣'), false, 'un titre long mérite une vraie traduction');
  assert.ok(motsFrancais('嘻哈宽松卫衣').includes('hip-hop'));
  assert.equal(epurer('【现货秒发】Carhartt B01'), 'Carhartt B01');
  assert.equal(remplacerMarques('Carhartt卡哈特B01'), 'Carhartt B01');
  assert.equal(remplacerMarques('克罗心戒指'), 'Chrome Hearts 戒指');
  assert.deepEqual(separerMarque('Acne Studios 25ss 破洞牛仔裤'), { marque: 'Acne Studios 25ss', reste: '破洞牛仔裤' });
});

test('Options : tailles et couleurs', () => {
  const valeurs = noms => noms.map(nom => ({ nom }));
  assert.equal(nomAxe({ nom: '颜色分类', valeurs: valeurs(['黑']) }), 'Couleur');
  assert.equal(nomAxe({ nom: 'jeans', valeurs: valeurs(['28', '30', '32']) }), 'Taille');
  assert.equal(nomAxe({ nom: 'jeans', valeurs: valeurs(['bleu', '30']) }), 'jeans');
  assert.equal(valeurFrancaise('Dark Blue'), 'Bleu foncé');
  assert.equal(valeurFrancaise('均码'), 'Taille unique');
  assert.equal(valeurFrancaise('One Size'), 'Taille unique');
  assert.equal(valeurFrancaise('Gray / Trousers'), 'Gris / pantalon');
  assert.equal(valeurFrancaise('灰色/卫衣'), 'Gris / sweat');
  assert.equal(valeurFrancaise('M/L'), null);
  assert.equal(valeurFrancaise('constructor'), null);
  assert.equal(valeurFrancaise('Washed Blue (Ab Ripped)'), null);
});

test('Types : une veste en jean n’est pas un jean', () => {
  assert.equal(typeArticle({ zh: '牛仔夹克' }), 'veste');
  assert.equal(typeArticle({ zh: '水洗牛仔裤' }), 'jean');
  assert.equal(typeArticle({ en: 'Washed Jeans' }), 'jean');
  assert.equal(typeArticle({ en: 'Graphic Tee' }), 'tshirt');
  assert.equal(typeArticle({ zh: '定制链接' }), 'autre');
  assert.equal(typeArticle({ zh: '白云牛仔（客户定制）' }), 'jean');
  assert.equal(typeArticle({ zh: '深灰短牛仔' }), 'short');
  assert.equal(typeArticle({ zh: '牛仔短外套' }), 'veste');
  assert.equal(typeArticle({ zh: '云朵纯白亨利衫' }), 'tshirt');
});

test('Filtres : texte français, prix, stock, nouveautés et tri', () => {
  const articles = [
    { id: '1', titre: { zh: '黑色牛仔裤' }, prix: 300, stock: 4, ventes: 2 },
    { id: '2', titre: { zh: '蓝色牛仔裤' }, prix: 100, stock: 0, ventes: 9, nouveau: true },
    { id: '3', titre: { zh: '黑色夹克' }, prix: null, stock: null },
    { id: '4', titre: { zh: '', en: 'Black Hoodie' }, prix: 50, stock: 1 },
  ];
  const ids = c => filtrer(articles, c).map(a => a.id).join('');
  assert.equal(ids({}), '1234');
  assert.equal(ids({ q: 'jeans' }), '12');
  assert.equal(ids({ q: 'noir' }), '134');
  assert.equal(ids({ q: 'JEAN noir' }), '1');
  assert.equal(ids({ q: 'sweat capuche' }), '4');
  assert.equal(ids({ type: 'jean', tri: 'prix' }), '21');
  assert.equal(ids({ tri: 'prix' }), '4213');
  assert.equal(ids({ tri: '-prix' }), '1243');
  assert.equal(ids({ tri: 'ventes' })[0], '2');
  assert.equal(ids({ stock: true }), '134');
  assert.equal(ids({ nouveau: true }), '2');
  assert.equal(ids({ min: 60, max: 300 }), '12');
  assert.deepEqual(compterTypes(articles, { q: 'noir', type: 'jean' }).map(t => [t.id, t.n]).sort(), [['jean', 1], ['sweat', 1], ['veste', 1]]);
});

test('Marques : lues dans les titres, sous toutes leurs écritures', () => {
  const articles = titres => titres.map(zh => ({ titre: { zh } }));
  const lire = (...titres) => { const a = articles(titres); const m = lireMarques(a); return a.map(x => [...m.de(x)].map(m.nom).sort()); };
  assert.deepEqual(lire(
    'Martine rose 26SS 蓝色条纹连帽卫衣', 'RickOwens黑色牛仔裤', 'RO长款羽绒服', 'ERD24FW 忧郁的富二代 短袖', '巴黎世家24SS 夹克', '巴黎时装周同款 夹克',
    'anonymous club匡威 板鞋', 'Supreme+Nike coat', 'Rock n roll 短袖', '蓝色兔子毛衣',
  ), [['Martine Rose'], ['Rick Owens'], ['Rick Owens'], ['Enfants Riches Déprimés'], ['Balenciaga'], [], ['Anonymous Club', 'Converse'], ['Nike', 'Supreme'], [], []]);
  assert.deepEqual(lire('Skoloct 25ss 短袖', 'SKOLOCT 牛仔裤', 'Abo红边布', '夹克 skoloct 联名'), [['Skoloct'], ['Skoloct'], [], ['Skoloct']], 'une marque inconnue compte si le vendeur la répète');
  assert.deepEqual(lire('OL风格 牛皮腰带', 'OL风格 直筒牛仔裤', 'DRILL风美式 短袖', 'Drill嘻哈 卫衣', 'Vintage 牛仔裤', 'vintage直筒牛仔裤'), Array(6).fill([]), 'un style n’est pas une marque');
  assert.deepEqual(lire('Am I late 卫衣', 'BC polo', '宽松 bc 短袖'), [[], ['Brunello Cucinelli'], []], 'au milieu d’un titre, un sigle ne compte qu’en majuscules');
});

test('Marques : les rayons du vendeur aident quand ils existent', () => {
  const rayon = (id, nom, dedans) => ({ id, nom, n: 3, ...(dedans && { dedans }) });
  const parMarque = rayonsDeMarque([rayon('1', 'T恤', [rayon('11', 'LV'), rayon('12', 'Enfants Riches Deprimes（ERD）'), rayon('13', 'Youngla'), rayon('14', 'Drama Call'), rayon('15', 'Other Brands')]), rayon('2', '鞋子', [rayon('21', 'LV')]), rayon('3', 'NEW')]);
  assert.deepEqual([...parMarque.values()].map(m => [m.nom, m.rayons.map(r => r.id)]), [['Louis Vuitton', ['11', '21']], ['Enfants Riches Déprimés', ['12']], ['YoungLA', ['13']], ['Drama Call', ['14']]]);
  const [a, b] = [{ titre: { zh: 'Drama Call hoodie' } }, { titre: { zh: 'hoodie' } }];
  const m = lireMarques([a, b], parMarque);
  assert.deepEqual([[...m.de(a)].map(m.nom), [...m.de(b)]], [['Drama Call'], []], 'leurs noms se cherchent aussi dans les titres');
  assert.deepEqual(filtrer([a, b], { marque: 'dramacall', marquesDe: m.de }), [a]);
  assert.deepEqual(filtrer([a, b], { marque: SANS_MARQUE, marquesDe: m.de }), [b]);
  assert.deepEqual(rayonsDeMarque(undefined).size, 0);
});

test('Vendeurs trouvés : le bon nom, puis les plus ressemblants, puis les autres', () => {
  const b = (nom, proche = 0, exact = false) => [nom, { nom, proche, exact }];
  const { exactes, proches, autres } = trier(new Map([b('autre'), b('un peu', 0.6), b('le bon', 1, true), b('presque', 0.9)]));
  assert.deepEqual([exactes, proches, autres].map(l => l.map(v => v.nom)), [['le bon'], ['presque', 'un peu'], ['autre']]);
  assert.equal(trier(new Map(Array.from({ length: 30 }, (_, i) => b('n' + i, 0.6)))).proches.length, 8, 'une courte liste suffit');
});

test('Miniatures : seulement pour les serveurs qui savent les faire', () => {
  assert.equal(vignette('https://si.geilicdn.com/a.jpg'), 'https://si.geilicdn.com/a.jpg.webp?w=300&h=375&cp=1', 'comme les cartes : un peu plus haute que large');
  assert.equal(vignette('https://si.geilicdn.com/a.jpg', 200), 'https://si.geilicdn.com/a.jpg.webp?w=200&h=200&cp=1');
  assert.equal(vignette('https://img.alicdn.com/a.jpg', 200), 'https://img.alicdn.com/a.jpg_200x200q90.jpg_.webp');
  assert.equal(vignette('https://ailleurs.example/a.jpg'), 'https://ailleurs.example/a.jpg');
  assert.equal(vignette(null), null);
});
