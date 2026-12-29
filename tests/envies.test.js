/** La wishlist suit ses articles, et une fiche s'affiche même quand le service qui les lit est en panne. */
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { articlesOopbuy, articlesWeidian, boutiqueWeidian, donneesJetables, fauxInternet, json } from './outils.js';

const donnees = await donneesJetables();
const { remplacerFetch } = await import('../serveur/lib/reseau.js');
const boutiques = await import('../serveur/lib/boutiques.js');
const envies = await import('../serveur/lib/envies.js');
const perso = await import('../serveur/lib/perso.js');
const articles = await import('../serveur/lib/articles.js');
const { toutEnregistrer } = await import('../serveur/lib/stockage.js');

const HEURE = 3600_000;
let maintenant = Date.UTC(2026, 11, 1);
mock.timers.enable({ apis: ['Date'], now: maintenant });
const avancer = ms => { maintenant += ms; mock.timers.setTime(maintenant); };
after(async () => { mock.timers.reset(); await toutEnregistrer(); await donnees.effacer(); });

let visites = [];
const internet = routes => { const f = fauxInternet(routes); remplacerFetch(f.appeler); visites = f.visites; };
const chez = liste => internet([['?userid=11111', boutiqueWeidian('松果')], ['getItemList', articlesWeidian(liste)]]);
const boutique = { plateforme: 'weidian', id: '11111', nom: '松果' };
const envie = (id, prix, plus) => ({ plateforme: 'weidian', id, empreinte: `w${id}`, titre: { zh: 'x' }, prix, boutique, t: maintenant, ...plus });
const lire = async () => {
  const etats = [];
  await envies.suivre(m => { if (m.e === 'envies') etats.push(m.etats); });
  return etats;
};

test('Prix qui bouge, article épuisé ou retiré : la wishlist le dit', async () => {
  chez([['1', '牛仔裤', '300'], ['2', '夹克', '200'], ['3', '卫衣', '150'], ['4', '帽子', '50']]);
  await boutiques.suivre('weidian', '11111', () => {});
  avancer(1000);
  await envies.noter('un', envie('1', 300));
  await envies.noter('deux', envie('2', 260)); // sa taille coûte plus cher que le prix de la liste
  await envies.noter('trois', envie('3', 150));
  await envies.noter('achete', envie('4', 50, { achete: maintenant }));
  await envies.noter('ailleurs', envie('9', 10, { boutique: null }));
  assert.equal((await perso.tout()).liste.deux.repere, 200, 'on compare le prix de la liste avec le prix de la liste');

  chez([['1', '牛仔裤', '240'], ['2', '夹克', '180']]);
  let etats = await lire();
  assert.deepEqual([etats.length, visites.length], [1, 0], 'une boutique lue récemment n’est pas relue');
  assert.deepEqual(Object.values(etats[0]).map(e => e.avant), [null, null, null]);

  avancer(7 * HEURE);
  etats = await lire();
  assert.equal(etats.length, 2, 'd’abord ce qu’on sait, puis la version relue');
  assert.deepEqual(etats[1].un, { stock: 3, disparu: false, prix: 240, avant: 300, pareil: true });
  assert.deepEqual(etats[1].deux, { stock: 3, disparu: false, prix: 180, avant: 200, pareil: false }, 'le prix noté pour ta taille reste affiché');
  assert.equal(etats[1].trois.disparu, true);
  assert.deepEqual(Object.keys(etats[1]).sort(), ['deux', 'trois', 'un'], 'rien sur ce qui est acheté ou sans boutique connue');

  // Changer une note ne change pas le prix de départ ; racheter le même article, si.
  const { liste } = await perso.tout();
  await envies.noter('un', { ...liste.un, note: 'pour été', repere: undefined });
  assert.equal((await perso.tout()).liste.un.repere, 300);
  await envies.noter('un', envie('1', 240));
  assert.equal((await perso.tout()).liste.un.repere, 240);
});

test('Une envie dont la boutique n’a jamais été lue n’est ni épuisée, ni retirée', async () => {
  internet([]);
  await perso.vider('liste');
  await envies.noter('inconnue', envie('5', 80, { boutique: { plateforme: 'weidian', id: '22222', nom: '?' } }));
  assert.deepEqual((await lire())[0], { inconnue: null });
});

test('Service en panne : la fiche montre la photo, le nom et le prix de la boutique', async () => {
  const jeton = '0000AbCdEfGhIjKlMnOp';
  const panne = msg => ['goodsSearch', url => json(url.includes('toLocalUrl') ? { data: { itemId: '800000000000' } } : { code: 400, msg })];
  const liste = ['webapi.oopbuy.com/shop/pub/goods/list', url => (/[?&]page=1&/.test(url) ? articlesOopbuy([[jeton, '破洞牛仔裤', 129]]) : articlesOopbuy([]))];
  internet([liste, ['shop/pub/info', json({ success: true, result: { shopName: 'KZ的店' } })], panne('Failed to get product details. Please try again later.')]);
  let empreinte;
  await boutiques.suivre('taobao', '200000000', m => { if (m.e === 'articles') empreinte = m.liste[0].empreinte; });
  const f = await articles.fiche('taobao', jeton, { boutique: '200000000', empreinte });
  assert.deepEqual([f.partiel, f.titre.zh, f.prix, f.images.length, f.boutique.id], [true, '破洞牛仔裤', 129, 1, '200000000']);
  await assert.rejects(articles.fiche('taobao', '700000000001'), { genre: 'panne', message: /en panne en ce moment. Ça ne vient pas de toi/ });
  internet([panne('This product does not exist or is no longer available.')]);
  await assert.rejects(articles.fiche('taobao', '700000000002'), { genre: 'introuvable' });
});

test('Seules les vraies boutiques peuvent nommer un fichier', async () => {
  for (const b of [null, {}, { plateforme: 'taobao' }, { plateforme: 'taobao', id: 12345678 }, { plateforme: 'taobao', id: '../../x' }, { plateforme: 'constructor', id: '12345678' }, { plateforme: '1688', id: '12345678' }]) {
    assert.equal(boutiques.lisible(b), false, JSON.stringify(b));
  }
  await assert.rejects(boutiques.ouvrir('taobao', '..\\..\\x'), { genre: 'introuvable' });
  assert.equal(boutiques.lisible(boutique), true);
});
