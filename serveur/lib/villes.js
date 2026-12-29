/** Noms français des villes et provinces que les vendeurs indiquent en chinois. */
const VILLES = {
  北京: 'Pékin', 上海: 'Shanghai', 天津: 'Tianjin', 重庆: 'Chongqing', 广州: 'Canton', 深圳: 'Shenzhen', 东莞: 'Dongguan', 佛山: 'Foshan',
  中山: 'Zhongshan', 惠州: 'Huizhou', 汕头: 'Shantou', 揭阳: 'Jieyang', 潮州: 'Chaozhou', 珠海: 'Zhuhai', 江门: 'Jiangmen', 杭州: 'Hangzhou',
  宁波: 'Ningbo', 温州: 'Wenzhou', 嘉兴: 'Jiaxing', 金华: 'Jinhua', 义乌: 'Yiwu', 绍兴: 'Shaoxing', 湖州: 'Huzhou', 台州: 'Taizhou',
  南京: 'Nankin', 苏州: 'Suzhou', 无锡: 'Wuxi', 常州: 'Changzhou', 徐州: 'Xuzhou', 南通: 'Nantong', 扬州: 'Yangzhou', 盐城: 'Yancheng',
  福州: 'Fuzhou', 厦门: 'Xiamen', 泉州: 'Quanzhou', 莆田: 'Putian', 漳州: 'Zhangzhou', 晋江: 'Jinjiang', 石狮: 'Shishi',
  成都: 'Chengdu', 武汉: 'Wuhan', 长沙: 'Changsha', 郑州: 'Zhengzhou', 洛阳: 'Luoyang', 西安: "Xi'an", 青岛: 'Qingdao', 济南: 'Jinan', 临沂: 'Linyi',
  沈阳: 'Shenyang', 大连: 'Dalian', 哈尔滨: 'Harbin', 长春: 'Changchun', 石家庄: 'Shijiazhuang', 保定: 'Baoding', 合肥: 'Hefei', 南昌: 'Nanchang',
  昆明: 'Kunming', 贵阳: 'Guiyang', 南宁: 'Nanning', 海口: 'Haikou', 太原: 'Taiyuan', 兰州: 'Lanzhou', 香港: 'Hong Kong', 澳门: 'Macao', 台北: 'Taipei',
  浙江: 'Zhejiang', 广东: 'Guangdong', 福建: 'Fujian', 江苏: 'Jiangsu', 山东: 'Shandong', 河北: 'Hebei', 河南: 'Henan', 湖北: 'Hubei', 湖南: 'Hunan',
  四川: 'Sichuan', 安徽: 'Anhui', 江西: 'Jiangxi', 辽宁: 'Liaoning', 吉林: 'Jilin', 黑龙江: 'Heilongjiang', 陕西: 'Shaanxi', 山西: 'Shanxi',
  云南: 'Yunnan', 贵州: 'Guizhou', 广西: 'Guangxi', 海南: 'Hainan', 甘肃: 'Gansu', 新疆: 'Xinjiang', 内蒙古: 'Mongolie-Intérieure',
};

/** « 杭州 » + « 浙江 » → « Hangzhou ». Renvoie `null` si rien n'est indiqué. */
export function ville(nom, province) {
  const propre = v => String(v ?? '').replace(/[市省]$/, '').trim();
  const v = propre(nom);
  const p = propre(province);
  return VILLES[v] ?? VILLES[p] ?? (v || p || null);
}
