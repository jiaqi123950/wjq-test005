'use strict';
/** 首次启动时写入演示数据，方便直接看到效果；账号 demo / 123456 */
const store = require('./store');
const auth = require('./auth');

function seedIfEmpty() {
  if (store.db.users.length || store.db.products.length) return;

  const now = Date.now();
  const hour = 3600 * 1000;

  const demo = {
    id: store.uid('u'), username: 'demo', nickname: '林小满',
    password: auth.hashPassword('123456'),
    campus: '郑州工商学院 · 中牟校区', contact: '微信 xiaoman_2024',
    createdAt: now - 40 * 24 * hour,
  };
  const other = {
    id: store.uid('u'), username: 'azhe', nickname: '阿哲',
    password: auth.hashPassword('123456'),
    campus: '郑州工商学院 · 中牟校区', contact: 'QQ 100200300',
    createdAt: now - 30 * 24 * hour,
  };
  store.db.users.push(demo, other);

  const raw = [
    {
      title: 'iPad 9 代 64G WiFi 版 + 原装充电器',
      price: 1580, category: 'digital', ownerId: demo.id, age: 3, views: 268,
      description: '大一入学买的，全程贴膜带壳，屏幕无划痕，电池健康 92%。看网课、记笔记、追剧都很流畅。配件有原装充电头和数据线，包装盒还在，可当面验机。',
      images: ['/seed/ipad.jpg'],
    },
    {
      title: '《高等数学》上下册 + 同步习题册（有少量笔记）',
      price: 25, category: 'book', ownerId: other.id, age: 8, views: 142,
      description: '同济第七版，上册有重点标注和少量笔记，下册几乎全新，习题册只写了前三章。考研或期末突击都合适，图书馆门口自取。',
      images: ['/seed/books.jpg'],
    },
    {
      title: '捷安特山地车 21 速 通勤代步',
      price: 320, category: 'sport', ownerId: demo.id, age: 20, views: 96,
      description: '骑了一年多，车况良好，刚换的新刹车皮和内胎，链条上过油。车锁和打气筒一起送。毕业了带不走，诚心出。',
      images: ['/seed/bike.jpg'],
    },
    {
      title: '宿舍护眼台灯 三档调光 可充电',
      price: 35, category: 'life', ownerId: other.id, age: 26, views: 73,
      description: 'USB 充电款，三档色温可调，晚上熄灯后看书不刺眼。用了一学期，功能完好，附赠充电线。',
      images: ['/seed/lamp.jpg'],
    },
    {
      title: '87 键机械键盘 青轴 白光背光',
      price: 120, category: 'digital', ownerId: other.id, age: 48, views: 187,
      status: 'sold',
      description: '打字手感清脆，键帽无打油，背光正常。因为换了静音键盘所以出掉，可试敲。',
      images: ['/seed/keyboard.jpg'],
    },
    {
      title: '41 寸民谣吉他 送琴包 + 变调夹',
      price: 260, category: 'other', ownerId: demo.id, age: 60, views: 121,
      description: '大一社团买的，音准正常无开裂，琴弦刚换过。琴包、拨片、变调夹、背带一起给，适合零基础练习。',
      images: ['/seed/guitar.jpg'],
    },
    {
      title: '全新运动鞋 42 码 白色（买错码）',
      price: 99, category: 'fashion', ownerId: other.id, age: 72, views: 54,
      description: '官网买的，尺码偏小一码，试穿一次就放回鞋盒了，吊牌还在。42 码内长 26cm，介意勿拍。',
      images: ['/seed/shoes.jpg'],
    },
  ];

  const products = raw.map((item) => {
    const product = {
      id: store.uid('p'),
      ownerId: item.ownerId,
      title: item.title,
      price: item.price,
      description: item.description,
      category: item.category,
      images: item.images,
      status: item.status || 'on',
      views: item.views,
      createdAt: now - item.age * hour,
      updatedAt: now - item.age * hour,
    };
    store.db.products.push(product);
    return product;
  });

  const first = products[0];
  const chatter = {
    id: store.uid('m'), productId: first.id, fromUserId: other.id,
    content: '同学你好，电池健康是 92% 吗？能不能便宜一点，1400 我今晚就可以来拿。',
    createdAt: now - 2 * hour,
  };
  const reply = {
    id: store.uid('m'), productId: first.id, fromUserId: demo.id,
    content: '是的 92%，1400 有点低了，1500 可以送你一个保护壳，晚上八点后在宿舍楼下交易。',
    createdAt: now - 1 * hour,
  };
  store.db.messages.push(chatter, reply);

  store.save();
  console.log('[seed] 已写入演示数据，账号 demo / azhe，密码均为 123456');
}

module.exports = { seedIfEmpty };
