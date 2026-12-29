/** Liens courts, numéros, Yupoo, recherche par nom : ce que devient ce que tu colles. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { boutiqueWeidian, donneesJetables, fauxInternet, json, pageWeidian, vers } from './outils.js';

const donnees = await donneesJetables();
await writeFile(path.join(donnees.dossier, 'annuaire.json'), JSON.stringify([ // des boutiques déjà croisées, dont une avec ses surnoms
  { plateforme: 'weidian', id: '1700000000', nom: '松果weidian', alias: ['songguo weidian', 'songguo'] },
  { plateforme: 'taobao', id: '200000000', nom: 'KZ的店', alias: ['comet k', 'kz de dian'], vendeur: '2200000000' },
  { plateforme: 'taobao', id: '60000000', nom: '77km', vendeur: '740000000' },
]));
const { remplacerFetch, hoteAutorise } = await import('../serveur/lib/reseau.js');
const { resoudre, chercherParNom } = await import('../serveur/lib/recherche.js');
const { comparerA } = await import('../serveur/lib/noms.js');
const articles = await import('../serveur/lib/articles.js');
const perso = await import('../serveur/lib/perso.js');
const { toutEnregistrer } = await import('../serveur/lib/stockage.js');
after(async () => { await toutEnregistrer(); await donnees.effacer(); });

const internet = routes => { const f = fauxInternet(routes); remplacerFetch(f.appeler); return f; };
const PANNE = () => new Response('', { status: 503 });

test('Un lien court mène à sa vraie destination', async () => {
  internet([['k.youshop10.com', vers('https://weidian.com/item.html?itemID=7800000000&wfr=c')]]);
  assert.deepEqual(await resoudre('https://k.youshop10.com/AbCd1234'), { type: 'article', plateforme: 'weidian', id: '7800000000' });
  internet([['m.tb.cn', new Response('<script>var url = "https:\\/\\/shop200000000.taobao.com\\/";</script>')]]);
  assert.deepEqual(await resoudre('https://m.tb.cn/h.5abcDEF?tk=xyz'), { type: 'boutique', plateforme: 'taobao', id: '200000000' });
});

test('Un lien court ne peut pas emmener le site ailleurs que chez les marchands', async () => {
  for (const piege of ['http://127.0.0.1:8750/api/depart', 'https://exemple.test/', 'http://192.168.1.1/', 'https://weidian.com.exemple.test/']) {
    const { visites } = internet([['k.youshop10.com', vers(piege)]]);
    await assert.rejects(resoudre('https://k.youshop10.com/AbCd1234'), { genre: 'refus' });
    assert.deepEqual(visites, ['https://k.youshop10.com/AbCd1234']);
  }
  for (const u of ['http://weidian.com/', 'https://weidian.com:444/', 'https://a:b@weidian.com/', 'https://faux-weidian.com/']) assert.equal(hoteAutorise(new URL(u)), false, u);
});

test('Un album Yupoo donne les articles qu’il cite', async () => {
  internet([['yupoo.com', new Response('<title>Jean noir | Mon vendeur</title><a href="https://x.yupoo.com/external?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D7500000000">lien</a>')]]);
  const r = await resoudre('https://monvendeur.x.yupoo.com/albums/100000002?uid=1');
  assert.equal(r.titre, 'Jean noir');
  assert.deepEqual(r.trouves, [{ type: 'article', plateforme: 'weidian', id: '7500000000' }]);
});

test('Un numéro seul : trouvé, introuvable ou panne', async () => {
  const RIEN = [['weidian.com', new Response('<html></html>')], ['cssbuy.com', json({ code: 400 })], ['oopbuy.com', json({ success: false })], ['fishgoo.com', json({})]];
  internet([['?userid=1700000000', boutiqueWeidian('松果weidian')], ...RIEN]);
  const r = await resoudre('1700000000');
  assert.deepEqual([r.type, r.plateforme, r.id, r.nom], ['boutique', 'weidian', '1700000000', '松果weidian']);
  internet(RIEN);
  await assert.rejects(resoudre('123456789'), { genre: 'introuvable' });
  internet([['weidian.com', PANNE], ...RIEN]);
  await assert.rejects(resoudre('987654321'), { genre: 'panne' });
});

async function chercher(texte, options) {
  const messages = [];
  await chercherParNom(texte, m => messages.push(m), options);
  return messages;
}
const boutiquesTrouvees = messages => messages.filter(m => m.e === 'boutiques').flatMap(m => m.liste);

test('Un Vitrine tout neuf commence vide', async () => {
  assert.deepEqual(await perso.tout(), { boutiques: {}, favoris: {}, liste: {}, vus: {}, reglages: {} });
});

test('Les boutiques déjà croisées se retrouvent par leur nom, même sans Internet', async () => {
  internet([['', PANNE]]);
  for (const [saisie, id] of [['KZ的店', '200000000'], ['comet k', '200000000'], ['松果weidian', '1700000000'], ['松果 WEIDIAN', '1700000000'], ['77KM', '60000000']]) {
    const messages = await chercher(saisie);
    assert.deepEqual(boutiquesTrouvees(messages).filter(b => b.exact).map(b => b.id), [id], saisie);
    assert.ok(messages.some(m => m.e === 'alerte'), 'la panne est signalée');
    assert.equal(messages.at(-1).e, 'fin');
  }
});

/** Une recherche Weidian : chaque article vient d'une boutique, dont le numéro est dans l'adresse de la photo. */
const articlesDe = boutiques => json({ status: { code: 0 }, result: { items: boutiques.map((id, i) => ({ itemId: 6660000 + i, title: '夹克', mainPicUrl: `https://si.geilicdn.com/resource${id}-a${i}.jpg`, priceYuan: '99' })) } });
const RIEN_TAOBAO = ['oopbuy.com', json({ success: true, result: { records: [] } })];

test('Si personne ne porte ce nom, les noms proches sont proposés, le plus proche en premier', async () => {
  internet([
    ['home.searchByText', articlesDe(['777101', '777102', '777103'])],
    ['userid=777101', boutiqueWeidian('青木茶生活')], ['userid=777102', boutiqueWeidian('青木Studio')], ['userid=777103', boutiqueWeidian('老李皮鞋')],
    RIEN_TAOBAO,
  ]);
  const messages = await chercher('青木清仓店');
  const trouvees = boutiquesTrouvees(messages);
  assert.ok(trouvees.every(b => !b.exact));
  assert.deepEqual(trouvees.filter(b => b.proche).sort((a, b) => b.proche - a.proche).map(b => b.nom), ['青木Studio', '青木茶生活']);
  assert.ok(!messages.some(m => m.e === 'alerte'), 'ne rien trouver n’est pas une panne');

  // Les boutiques croisées restent dans le carnet : elles sont proposées même sans Internet.
  internet([['', PANNE]]);
  const proposees = boutiquesTrouvees(await chercher('青木studo'));
  assert.deepEqual([proposees[0].nom, proposees[0].exact, proposees[0].connue], ['青木Studio', false, true]);
  assert.deepEqual(boutiquesTrouvees(await chercher('comet')).map(b => b.nom), ['KZ的店'], 'le surnom compte aussi');
});

test('Deux noms se ressemblent s’ils partagent ce qui les distingue des autres', () => {
  const proche = (a, b) => comparerA(a)(b);
  for (const [a, b] of [['foxstore', 'FOX STORE'], ['ｑｉｎｇｍｕ', 'qingmu']]) assert.equal(proche(a, b), 1, a);
  for (const [a, b] of [['foxstor', 'FOX STORE'], ['bluefox', 'Bluefox studio'], ['青木清仓', '青木清仓店'], ['松古weidian', '松果weidian'], ['MAD', 'MAD服饰工作室']]) assert.ok(proche(a, b) > 0.55, `${a} ~ ${b}`);
  for (const [a, b] of [['青木清仓店', '东方清仓店'], ['MAD', 'madagascar'], ['MAD', '松木made'], ['小王服饰旗舰店', '老李服饰旗舰店'], ['KZ', '']]) assert.equal(proche(a, b), 0, `${a} ≠ ${b}`);
});

test('Un nom coupé par l’écran retrouve le nom entier', async () => {
  internet([['home.searchByText', articlesDe(['777201'])], ['userid=777201', boutiqueWeidian('城市节奏life男装工作室')], RIEN_TAOBAO]);
  assert.deepEqual(boutiquesTrouvees(await chercher('城市节奏life', { coupe: true })).map(b => b.exact), [true]);
  assert.ok(boutiquesTrouvees(await chercher('城市节奏life')).every(b => !b.exact && b.proche > 0.55), 'tapé en entier, ce n’est qu’un nom proche');
});

test('Le message mis après le nom ne gêne pas', async () => {
  const { visites } = internet([['home.searchByText', articlesDe(['777301'])], ['userid=777301', boutiqueWeidian('小螃蟹 club（本店唯一）')], RIEN_TAOBAO]);
  assert.deepEqual(boutiquesTrouvees(await chercher('小螃蟹 club（本店唯一）')).map(b => b.exact), [true]);
  assert.ok(visites.some(v => decodeURIComponent(v).includes('"keyword":"小螃蟹 club"')), 'on cherche le nom, sans le message');
  assert.ok(boutiquesTrouvees(await chercher('小螃蟹club')).every(b => b.exact), 'le nom seul suffit');
});

test('Les articles vus sur une capture retrouvent un vendeur Taobao que son nom ne fait pas sortir', async () => {
  internet([
    ['home.searchByText', articlesDe([])],
    ['product/search/keyword', u => json({ success: true, result: { records: decodeURIComponent(u).includes('nordwind北风款') ? [{ spuNo: '900000000001', subjectCn: 'nordwind北风款夹克', mainImg: 'https://img.alicdn.com/i1/55512345/a.jpg', cnyprice: 125 }] : [] } })],
    ['goodsSearch/detail', json({ code: 0, data: { title: 'nordwind北风款夹克', seller: { shopName: '某某清仓店', openId: '36100001' } } })],
  ]);
  const [b] = boutiquesTrouvees(await chercher('某某清仓店', { titres: ['nordwind北风款'] }));
  assert.deepEqual([b.plateforme, b.id, b.exact], ['taobao', '36100001', true]);
});

/** Une fiche Weidian donnée par la source de secours. */
const ficheSecours = (nom, numero) => json({ code: 0, data: {
  title: '破洞牛仔裤', titleEn: 'Ripped jeans', coverImage: 'https://si.geilicdn.com/a.jpg', images: ['https://si.geilicdn.com/a.jpg', 'https://si.geilicdn.com/b.jpg'], price: 260, sales: '99',
  properties: [{ id: '1', name: 'size', values: [{ id: '1', name: 'M' }, { id: '2', name: 'L' }] }], skus: [{ skuId: '11', properties: '1:1', price: 260, quantity: 3 }, { skuId: '12', properties: '1:2', price: 278, quantity: 4 }],
  seller: { shopName: nom, sellerUrl: 'https://weidian.com/?userid=' + numero, openId: null },
} });

test('Weidian : un vendeur se retrouve sans ouvrir les pages de Weidian', async () => {
  const { visites } = internet([
    ['home.searchByText', json({ status: { code: 0 }, result: { items: [{ itemId: 5550002, title: '夹克', mainPicUrl: 'https://si.geilicdn.com/pcitem1234599-a.jpg', priceYuan: '99' }] } })],
    ['goodsSearch/detail?source=3&itemId=5550002', ficheSecours('月光專案', '1600000000')], RIEN_TAOBAO,
  ]);
  const trouvees = boutiquesTrouvees(await chercher('月光专案'));
  assert.deepEqual(trouvees.map(b => [b.plateforme, b.id, b.exact]), [['weidian', '1600000000', true]], '专 et 專 : la même lettre, écrite autrement');
  assert.ok(!visites.some(v => v.includes('weidian.com/item.html')));
});

test('Quand Weidian refuse, le site n’insiste pas et le dit', async () => {
  const nombreux = Array.from({ length: 20 }, (_, i) => ({ itemId: 7770000 + i, title: '夹克', mainPicUrl: `https://si.geilicdn.com/pcitem90000${100 + i}-a.jpg`, priceYuan: '99' }));
  const { visites } = internet([['home.searchByText', json({ status: { code: 0 }, result: { items: nombreux } })], ['weidian.com/item.html', PANNE], RIEN_TAOBAO]);
  const messages = await chercher('完全陌生的名字');
  assert.ok(visites.filter(v => v.includes('item.html')).length <= 6, 'quelques essais seulement');
  assert.match(messages.find(m => m.e === 'alerte').message, /^Le nom de certains vendeurs Weidian ne peut pas être lu en ce moment. Ça ne vient pas de toi/);
  assert.equal(messages.at(-1).e, 'fin');
});

test('Le bon nom trouvé, la recherche n’attend pas les réponses qui traînent', async () => {
  let repondre;
  const lente = new Promise(ok => { repondre = ok; });
  internet([
    ['home.searchByText', articlesDe(['777501'])], ['userid=777501', boutiqueWeidian('快快找到')],
    ['product/search/keyword', () => lente.then(() => json({ success: true, result: { records: [] } }))],
  ]);
  const messages = await chercher('快快找到', { patience: 30 });
  assert.deepEqual([boutiquesTrouvees(messages)[0].exact, messages.at(-1).e], [true, 'fin']);
  repondre();
  await new Promise(ok => setTimeout(ok, 20));
  assert.equal(messages.at(-1).e, 'fin', 'plus rien n’est envoyé après la fin');
});

test('Un site qui ne répond pas ne bloque pas la recherche', async () => {
  let repondre;
  const lente = new Promise(ok => { repondre = ok; });
  internet([
    ['home.searchByText', articlesDe(['777601'])], ['userid=777601', boutiqueWeidian('慢慢等店')],
    ['product/search/keyword', () => lente.then(() => json({ success: true, result: { records: [] } }))],
  ]);
  const messages = await chercher('慢慢等', { maximum: 400 });
  assert.deepEqual(boutiquesTrouvees(messages).map(b => b.nom), ['慢慢等店']);
  assert.deepEqual(messages.slice(-2), [{ e: 'alerte', message: 'Taobao met trop de temps à répondre.' }, { e: 'fin' }]);
  repondre();
});

test('La recherche s’arrête quand la page est fermée', async () => {
  const { visites } = internet([['home.searchByText', articlesDe(['777401', '777402'])], RIEN_TAOBAO]);
  await chercher('页面已经关了', { ouverte: () => false });
  assert.equal(visites.filter(v => v.includes('userid=')).length, 0);
});

test('Page Weidian refusée : la fiche s’affiche quand même, avec sa boutique, ses prix et ses tailles', async () => {
  internet([['weidian.com/item.html', PANNE], ['goodsSearch/detail?source=3', ficheSecours('松果weidian', '1700000000')]]);
  const a = await articles.fiche('weidian', '7800000000');
  assert.deepEqual([a.plateforme, a.titre.zh, a.prix, a.prixMax, a.images.length], ['weidian', '破洞牛仔裤', 260, 278, 2]);
  assert.deepEqual(a.boutique, { plateforme: 'weidian', id: '1700000000', nom: '松果weidian' });
  assert.deepEqual(a.axes[0].valeurs.map(v => v.nom), ['M', 'L']);
  assert.deepEqual(a.modeles.map(m => [m.valeurs[0], m.prix, m.stock]), [['1', 260, 3], ['2', 278, 4]]);
  internet([['weidian.com', PANNE], ['cssbuy.com', PANNE]]);
  await assert.rejects(articles.fiche('weidian', '7800000001'), { genre: 'panne', message: /^Weidian/ });
  internet([['weidian.com', PANNE], ['cssbuy.com', json({ code: 400 })]]);
  await assert.rejects(articles.fiche('weidian', '7800000002'), { genre: 'introuvable' });
});

test('Un nouveau vendeur Weidian est trouvé par son nom', async () => {
  internet([
    ['home.searchByText', json({ status: { code: 0 }, result: { items: [{ itemId: 5550001, title: '牛仔裤', mainPicUrl: 'https://si.geilicdn.com/pcitem1234567-a.jpg', priceYuan: '99' }] } })],
    ['itemID=5550001', pageWeidian({ result: { default_model: { item_info: { shop_id: 777001 }, shop_info: { shopName: '老王牛仔' } } } })],
    ['oopbuy.com', json({ success: true, result: { records: [] } })],
  ]);
  const messages = await chercher('老王牛仔');
  const [b] = boutiquesTrouvees(messages);
  assert.deepEqual([b.plateforme, b.id, b.exact, b.articles], ['weidian', '777001', true, ['5550001']]);
});

test('Taobao : les articles sans rapport avec la recherche sont écartés', async () => {
  const article = (spuNo, subjectCn) => ({ spuNo, subjectCn, subject: '', mainImg: 'https://img.alicdn.com/a.jpg', cnyprice: 10 });
  internet([
    ['home.searchByText', json({ status: { code: 0 }, result: { items: [] } })],
    ['product/search/keyword', json({ success: true, result: { records: [article('jeton-1', 'Acne Studios 牛仔裤'), article('jeton-2', '完全没有关系')] } })],
  ]);
  const trouves = (await chercher('Acne Studios')).filter(m => m.e === 'articles').flatMap(m => m.liste);
  assert.deepEqual(trouves.map(a => a.id), ['jeton-1']);
});
