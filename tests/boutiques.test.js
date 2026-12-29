/** Mémoire des boutiques : nouveautés, prix qui bougent, pannes, source de secours. */
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { articlesOopbuy, articlesWeidian, boutiqueWeidian, donneesJetables, fauxInternet, json } from './outils.js';

const donnees = await donneesJetables();
const { remplacerFetch } = await import('../serveur/lib/reseau.js');
const boutiques = await import('../serveur/lib/boutiques.js');
const { toutEnregistrer } = await import('../serveur/lib/stockage.js');

const HEURE = 3600_000;
const JOUR = 24 * HEURE;
let maintenant = Date.UTC(2026, 11, 1);
mock.timers.enable({ apis: ['Date'], now: maintenant });
const avancer = ms => { maintenant += ms; mock.timers.setTime(maintenant); };

after(async () => {
  mock.timers.reset();
  await toutEnregistrer();
  await donnees.effacer();
});

/** Ouvre une boutique comme le fait la page, et rend ce qu'elle afficherait à la fin. */
async function visiter(plateforme, id, routes, options) {
  remplacerFetch(fauxInternet(routes).appeler);
  const articles = new Map();
  let infos = null;
  let fin = null;
  await boutiques.suivre(plateforme, id, m => {
    if (m.e === 'infos') infos = m.infos;
    if (m.e === 'articles') for (const a of m.liste) articles.set(a.empreinte, a);
    if (m.e === 'fin') fin = m;
  }, options);
  return { infos, fin, articles: fin.cles.map(c => articles.get(c)) };
}

const PANNE = () => new Response('', { status: 503 });
const noms = v => v.articles.map(a => a.titre.zh || a.titre.en);
const nouveaux = v => v.articles.filter(a => a.nouveau).map(a => a.titre.zh);

test('Weidian : nouveautés et baisses de prix', async () => {
  const routes = liste => [['?userid=11111', boutiqueWeidian('松果')], ['getItemList', articlesWeidian(liste)]];

  let v = await visiter('weidian', '11111', routes([['1', '牛仔裤', '300'], ['2', '夹克', '200']]));
  assert.equal(v.infos.nom, '松果');
  assert.ok(!JSON.stringify(v.infos).includes('138'), 'le téléphone du vendeur n’est jamais repris');
  assert.deepEqual(noms(v), ['牛仔裤', '夹克']);
  assert.deepEqual(nouveaux(v), [], 'à la première visite, rien n’est « nouveau »');

  avancer(2 * HEURE);
  v = await visiter('weidian', '11111', routes([['3', '卫衣', '150'], ['1', '牛仔裤', '240'], ['2', '夹克', '200']]));
  assert.deepEqual(nouveaux(v), ['卫衣']);
  assert.deepEqual(v.articles.map(a => a.prixAvant), [null, 300, null]);

  avancer(10 * 60_000);
  v = await visiter('weidian', '11111', routes([]));
  assert.deepEqual(nouveaux(v), ['卫衣'], 'encore « nouveau » pendant la même visite');

  avancer(2 * HEURE);
  v = await visiter('weidian', '11111', routes([['3', '卫衣', '150'], ['1', '牛仔裤', '240']]));
  assert.deepEqual(nouveaux(v), []);
  assert.deepEqual(noms(v), ['卫衣', '牛仔裤'], 'un article retiré par le vendeur disparaît');
});

test('Weidian : les rayons du vendeur, avec des articles que la liste ne montre plus', async () => {
  const rayon = (cateId, cateName, dedans = []) => ({ cateId, cateName, speCateItemNum: 2, childCateList: dedans });
  const arbre = json({ status: { code: 0 }, result: { cateList: [rayon(700, 'T恤', [rayon(701, 'LV'), rayon(702, ' ')])] } });
  const routes = [['?userid=44444', boutiqueWeidian('环球')], ['getItemList', articlesWeidian([['1', '牛仔裤', '300'], ['2', '短袖', '90']])], ['getCateTree', arbre], ['getCateItemList', articlesWeidian([['2', '短袖', '90'], ['9', '老短袖', '50']])]];
  const { appeler, visites } = fauxInternet(routes);
  remplacerFetch(appeler);
  const recus = [];
  await boutiques.suivre('weidian', '44444', m => recus.push(m));
  assert.deepEqual(recus.find(m => m.e === 'rayons').rayons, [{ id: '700', nom: 'T恤', n: 2, dedans: [{ id: '701', nom: 'LV', n: 2 }] }]);
  assert.ok(!visites.some(v => v.includes('getCateItemList')), 'un rayon ne se lit que si on l’ouvre');

  const lire = async voulus => { const l = []; await boutiques.lireRayons('weidian', '44444', voulus, m => l.push(m)); return l; };
  const lots = await lire(['701', '999']);
  assert.deepEqual(lots.map(m => [m.e, m.rayon, m.liste?.map(a => a.titre.zh)]), [['rayon', '701', ['短袖', '老短袖']], ['rayon-fini', '701', undefined], ['fin', undefined, undefined]]);
  const avant = visites.length;
  await lire(['701']);
  assert.equal(visites.length, avant, 'relu tout de suite : inutile de redemander');
  await assert.rejects(lire(['999']), { genre: 'introuvable' }, 'seuls les rayons de ce vendeur sont lus');
});

test('Une panne montre la dernière version connue, avec une explication', async () => {
  avancer(HEURE);
  const v = await visiter('weidian', '11111', [['weidian.com', PANNE]]);
  assert.deepEqual(noms(v), ['卫衣', '牛仔裤']);
  assert.match(v.fin.alerte, /Weidian/);
  await assert.rejects(visiter('weidian', '22222', [['weidian.com', PANNE]]), { genre: 'panne' });
});

test('Une boutique qui n’existe pas est annoncée comme telle', async () => {
  await assert.rejects(visiter('weidian', '33333', [['?userid=33333', new Response('<html></html>')], ['getItemList', articlesWeidian([])]]), { genre: 'introuvable' });
});

const OOPBUY = 'webapi.oopbuy.com/shop/pub/goods/list';
const NOM_TAOBAO = ['webapi.oopbuy.com/shop/pub/info', json({ success: true, result: { shopName: 'PV' } })];
const taobao = liste => [NOM_TAOBAO, [OOPBUY, articlesOopbuy(liste)]];

test('Taobao : les répétitions sont fusionnées, avec le vrai numéro et le vrai prix', async () => {
  const v = await visiter('taobao', '44444', taobao([['jeton-aaa', '破洞牛仔裤', 103], ['800000000000', '破洞牛仔裤', 100], ['jeton-bbb', '夹克', 50]]));
  assert.deepEqual(v.articles.map(a => [a.id, a.prix]), [['800000000000', 100], ['jeton-bbb', 50]]);
});

test('Taobao : un article oublié une fois par la source reste une semaine', async () => {
  avancer(HEURE);
  let v = await visiter('taobao', '44444', taobao([['jeton-ccc', '夹克', 51]]));
  assert.deepEqual(noms(v), ['夹克', '破洞牛仔裤']);
  assert.equal(v.articles[0].prixAvant, null, 'un écart de 2 % n’est pas un vrai changement de prix');
  avancer(8 * JOUR);
  v = await visiter('taobao', '44444', taobao([['jeton-ccc', '夹克', 40]]));
  assert.deepEqual(noms(v), ['夹克']);
  assert.equal(v.articles[0].prixAvant, 50);
});

test('Taobao : la source de secours sert une seule fois, sans doublons ensuite', async () => {
  const secours = json({ data: { records: [{ goodsId: 'jeton-usfans-1', title: 'Ripped Jeans', image: 'https://img.alicdn.com/x.jpg', price: 100 }] } });
  const panne = [NOM_TAOBAO, [OOPBUY, PANNE], ['usfans.com', async (u, o) => (JSON.parse(o.body).pageNum === 1 ? secours : json({ data: { records: [] } }))]];

  let v = await visiter('taobao', '55555', panne);
  assert.deepEqual(noms(v), ['Ripped Jeans']);
  assert.equal(v.articles[0].id, 'jeton-usfans-1', 'cet identifiant suffit pour ouvrir la fiche');
  assert.equal(v.fin.tronque, true);

  avancer(2 * HEURE);
  v = await visiter('taobao', '55555', taobao([['800000000000', '破洞牛仔裤', 97], ['777777777', '夹克', 60]]));
  assert.deepEqual(noms(v), ['破洞牛仔裤', '夹克'], 'pas de doublon avec la version de secours');
  assert.deepEqual(nouveaux(v), [], 'les mêmes articles ne sont pas « nouveaux »');

  avancer(2 * HEURE);
  v = await visiter('taobao', '55555', panne);
  assert.deepEqual(noms(v), ['破洞牛仔裤', '夹克'], 'une boutique déjà lue garde sa bonne version');
  assert.match(v.fin.alerte, /Taobao/);
  assert.doesNotMatch(v.fin.alerte, /oopbuy|cssbuy/i, 'les messages ne parlent pas des autres agents');
});

test('Accueil : le nombre de nouveautés attend ta prochaine visite', async () => {
  avancer(2 * HEURE);
  remplacerFetch(fauxInternet(taobao([['999999999', '毛衣', 70], ['800000000000', '破洞牛仔裤', 97], ['777777777', '夹克', 60]])).appeler);
  const r = await boutiques.resume('taobao', '55555', { relire: true });
  assert.equal(r.nouveaux, 1);
  assert.equal(r.total, 3);
  assert.deepEqual(r.articles.map(a => [a.titre.zh, a.nouveau]), [['毛衣', true], ['破洞牛仔裤', false], ['夹克', false]], 'la nouveauté est montrée en premier');
  const v = await visiter('taobao', '55555', []);
  assert.deepEqual(nouveaux(v), ['毛衣']);
  assert.equal((await boutiques.resume('taobao', '55555')).nouveaux, 0);
});
