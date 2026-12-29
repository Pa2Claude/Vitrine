import test from 'node:test';
import assert from 'node:assert/strict';
import { analyser, lienOrigine } from '../site/js/liens.js';

const boutique = (plateforme, id) => ({ type: 'boutique', plateforme, id });
const article = (plateforme, id) => ({ type: 'article', plateforme, id });

const CAS = [
  // Weidian
  ['https://weidian.com/?userid=1700000000', boutique('weidian', '1700000000')],
  ['https://weidian.com/?userid=1700000000&vc_h5QrCode=1', boutique('weidian', '1700000000')],
  ['https://shop1700000000.v.weidian.com/', boutique('weidian', '1700000000')],
  ['https://weidian.com/item.html?itemID=7500000000&spider_token=1234', article('weidian', '7500000000')],
  ['https://shop1700000000.v.weidian.com/item.html?itemID=7500000000', article('weidian', '7500000000')],
  ['weidian.com/?userid=1700000000', boutique('weidian', '1700000000')],
  ['HTTPS://WEIDIAN.COM/ITEM.HTML?ITEMID=7500000000', article('weidian', '7500000000')],
  ['https://k.youshop10.com/AbCd1234', { type: 'court', url: 'https://k.youshop10.com/AbCd1234' }],
  // Taobao et Tmall
  ['https://item.taobao.com/item.htm?id=800000000000&spm=a1z10', article('taobao', '800000000000')],
  ['https://item.taobao.com/item.htm?spm=a1z10&id=800000000000', article('taobao', '800000000000')],
  ['https://detail.tmall.com/item.htm?id=800000000000', article('taobao', '800000000000')],
  ['https://m.intl.taobao.com/detail/detail.html?id=800000000000', article('taobao', '800000000000')],
  ['https://world.taobao.com/item/800000000000.htm', article('taobao', '800000000000')],
  ['https://h5.m.taobao.com/awp/core/detail.htm?id=800000000000', article('taobao', '800000000000')],
  ['https://shop200000000.taobao.com', boutique('taobao', '200000000')],
  ['https://shop200000000.world.taobao.com/', boutique('taobao', '200000000')],
  ['https://shop.m.taobao.com/shop/shop_index.htm?shop_id=200000000', boutique('taobao', '200000000')],
  ['https://intl.taobao.com/sk/_b.AbCdEf', { type: 'court', url: 'https://intl.taobao.com/sk/_b.AbCdEf' }],
  ['https://m.tb.cn/h.5abcDEF?tk=xyz', { type: 'court', url: 'https://m.tb.cn/h.5abcDEF?tk=xyz' }],
  ['https://lining.tmall.com/', { type: 'boutique-nommee', url: 'https://lining.tmall.com/' }],
  ['https://distributor.taobao.global/apps/source/detail?mi_id=0000aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789AbCdEf', article('taobao', '0000aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789AbCdEf')],
  // Adresse d'une boutique cachée dans une redirection de Taobao
  ['https://aff.world.taobao.com/middle/outplc?pageId=abc123&h5Url=https%3A%2F%2Fshop60000000.taobao.com%2F%3Fspm%3D2021', boutique('taobao', '60000000')],
  ['https://intl.tmall.com/route?h5Url=https%3A%2F%2Faff.world.taobao.com%2Fmiddle%2Foutplc%3FpageId%3Dabc123%26h5Url%3Dhttps%253A%252F%252Fshop60000000.taobao.com%252F', boutique('taobao', '60000000')],
  // 1688 et Xianyu
  ['https://detail.1688.com/offer/900000000000.html', article('1688', '900000000000')],
  ['https://m.1688.com/offer/900000000000.html?x=1', article('1688', '900000000000')],
  ['https://shop12345678901a2.1688.com', { type: 'boutique-1688', url: 'https://shop12345678901a2.1688.com/' }],
  ['https://www.goofish.com/item?id=800000000000', article('xianyu', '800000000000')],
  // Agents
  ['https://www.kakobuy.com/item/details?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D7800000000&affcode=x', article('weidian', '7800000000')],
  ['https://www.superbuy.com/en/page/buy/?url=https%3A%2F%2Fitem.taobao.com%2Fitem.htm%3Fid%3D800000000000', article('taobao', '800000000000')],
  ['https://www.fishgoo.com/#/product?productLink=https%253A%252F%252Fweidian.com%252Fitem.html%253FitemID%253D7500000000', article('weidian', '7500000000')],
  ['https://www.cssbuy.com/item-800000000000.html', article('taobao', '800000000000')],
  ['https://www.cssbuy.com/item-micro-7500000000.html', article('weidian', '7500000000')],
  ['https://www.cssbuy.com/item-1688-900000000000.html', article('1688', '900000000000')],
  ['https://usfans.com/product/3/7500000000', article('weidian', '7500000000')],
  ['https://usfans.com/shop-home?channel=2&shopId=200000000', boutique('taobao', '200000000')],
  ['https://oopbuy.com/product/weidian/7500000000', article('weidian', '7500000000')],
  ['https://oopbuy.com/store?shopId=200000000&channel=TAOBAO', boutique('taobao', '200000000')],
  ['https://www.acbuy.com/product?id=7500000000&source=WD', article('weidian', '7500000000')],
  ['https://joyagoo.com/product?id=800000000000&platform=TAOBAO', article('taobao', '800000000000')],
  ['https://hoobuy.com/product/1/800000000000', article('taobao', '800000000000')],
  ['https://unagent.example/product/7/800000000000', { type: 'nombre', id: '800000000000' }],
  // Yupoo
  ['https://monvendeur.x.yupoo.com/albums/100000001?uid=1', { type: 'yupoo', url: 'https://monvendeur.x.yupoo.com/albums/100000001?uid=1' }],
  ['https://x.yupoo.com/external?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D7500000000', article('weidian', '7500000000')],
  // Texte partagé par les applis, numéros, noms
  ['【淘宝】7天无理由退货 https://item.taobao.com/item.htm?id=800000000000 CZ001 「水洗牛仔裤」点击链接直接打开', article('taobao', '800000000000')],
  ['regarde ça: https://weidian.com/item.html?itemID=7500000000.', article('weidian', '7500000000')],
  ['看看这个https://weidian.com/item.html?itemID=7500000000，超好看', article('weidian', '7500000000')],
  ['1700000000', { type: 'nombre', id: '1700000000' }],
  ['ID: 1700000000', { type: 'nombre', id: '1700000000' }],
  ['￥CZ0001 a1B2c3D4e5F￥', { type: 'nom', texte: '￥CZ0001 a1B2c3D4e5F￥' }],
  ['复制这条 ￥a1B2c3D4e5F￥ 打开淘宝', { type: 'code-taobao' }],
  ['松果weidian', { type: 'nom', texte: '松果weidian' }],
  ['  KZ的店 ', { type: 'nom', texte: 'KZ的店' }],
  ['77km', { type: 'nom', texte: '77km' }],
  ['Acne Studios', { type: 'nom', texte: 'Acne Studios' }],
  // Autres sites et saisies sans intérêt
  ['https://www.tiktok.com/@quelquun/video/123456789012', { type: 'inconnu', url: 'https://www.tiktok.com/@quelquun/video/123456789012', hote: 'tiktok.com' }],
  ['', { type: 'vide' }],
  ['    ', { type: 'vide' }],
];

for (const [saisie, attendu] of CAS) {
  test(`reconnaît : ${saisie.slice(0, 90) || '(vide)'}`, () => assert.deepEqual(analyser(saisie), attendu));
}

test('ne se laisse pas tromper par un site qui imite un nom connu', () => {
  assert.equal(analyser('https://weidian.com.pirate.example/?userid=1700000000').type, 'inconnu');
  assert.equal(analyser('https://fauxtaobao.com/item.htm?id=800000000000').plateforme, undefined);
});

test('ne boucle pas sur des adresses emboîtées sans fin', () => {
  let u = 'https://weidian.com/item.html?itemID=7500000000';
  for (let i = 0; i < 12; i++) u = 'https://agent.example/?url=' + encodeURIComponent(u);
  assert.ok(['inconnu', 'article'].includes(analyser(u).type));
});

test('supporte les valeurs inattendues', () => {
  for (const v of [null, undefined, 42, {}, 'http://', 'https://', '%%%', 'https://weidian.com/?userid=%E0%A4%A']) assert.ok(analyser(v).type);
});

test('fabrique les liens d’origine', () => {
  assert.equal(lienOrigine('article', 'weidian', '1'), 'https://weidian.com/item.html?itemID=1');
  assert.equal(lienOrigine('article', 'taobao', '800000000000'), 'https://item.taobao.com/item.htm?id=800000000000');
  assert.equal(lienOrigine('article', 'taobao', '0000aBcD'), null);
  assert.equal(lienOrigine('boutique', 'taobao', '200000000'), 'https://shop200000000.taobao.com/');
});
