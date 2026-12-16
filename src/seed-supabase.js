'use strict';
/**
 * 向 Supabase 写入演示数据：npm run seed
 * 需要先执行 supabase/schema.sql，并在 .env 里配置 SUPABASE_URL / SERVICE_ROLE_KEY。
 */
const repo = require('./repo');
const auth = require('./auth');

const PRODUCTS = [
  {
    title: 'iPad 9 代 64G WiFi 版 + 原装充电器', price: 1580, category: 'digital',
    images: ['/seed/ipad.jpg'], views: 268, ageHours: 3, owner: 0,
    description: '大一入学买的，全程贴膜带壳，屏幕无划痕，电池健康 92%。看网课、记笔记、追剧都很流畅。配件有原装充电头和数据线，包装盒还在，可当面验机。',
  },
  {
    title: '《高等数学》上下册 + 同步习题册（有少量笔记）', price: 25, category: 'book',
    images: ['/seed/books.jpg'], views: 142, ageHours: 8, owner: 1,
    description: '同济第七版，上册有重点标注和少量笔记，下册几乎全新，习题册只写了前三章。考研或期末突击都合适，图书馆门口自取。',
  },
  {
    title: '捷安特山地车 21 速 通勤代步', price: 320, category: 'sport',
    images: ['/seed/bike.jpg'], views: 96, ageHours: 20, owner: 0,
    description: '骑了一年多，车况良好，刚换的新刹车皮和内胎，链条上过油。车锁和打气筒一起送。毕业了带不走，诚心出。',
  },
  {
    title: '宿舍护眼台灯 三档调光 可充电', price: 35, category: 'life',
    images: ['/seed/lamp.jpg'], views: 73, ageHours: 26, owner: 1,
    description: 'USB 充电款，三档色温可调，晚上熄灯后看书不刺眼。用了一学期，功能完好，附赠充电线。',
  },
  {
    title: '87 键机械键盘 青轴 白光背光', price: 120, category: 'digital',
    images: ['/seed/keyboard.jpg'], views: 187, ageHours: 48, owner: 1, status: 'sold',
    description: '打字手感清脆，键帽无打油，背光正常。因为换了静音键盘所以出掉，可试敲。',
  },
  {
    title: '41 寸民谣吉他 送琴包 + 变调夹', price: 260, category: 'other',
    images: ['/seed/guitar.jpg'], views: 121, ageHours: 60, owner: 0,
    description: '大一社团买的，音准正常无开裂，琴弦刚换过。琴包、拨片、变调夹、背带一起给，适合零基础练习。',
  },
  {
    title: '全新运动鞋 42 码 白色（买错码）', price: 99, category: 'fashion',
    images: ['/seed/shoes.jpg'], views: 54, ageHours: 72, owner: 1,
    description: '官网买的，尺码偏小一码，试穿一次就放回鞋盒了，吊牌还在。42 码内长 26cm，介意勿拍。',
  },
];

async function main() {
  if (repo.mode !== 'supabase') {
    console.log('当前是本地 JSON 模式，未配置 Supabase。请先填好 .env 再执行。');
    process.exit(1);
  }

  const health = await repo.health();
  if (!health.ok) {
    console.error('数据库检查未通过，请先执行 supabase/schema.sql：');
    console.error(health.checks);
    process.exit(1);
  }

  const existing = await repo.users.findByUsername('demo');
  if (existing) {
    console.log('演示账号已存在，跳过写入。');
    return;
  }

  const demo = await repo.users.create({
    username: 'demo', nickname: '林小满',
    password: auth.hashPassword('123456'),
    campus: '郑州工商学院 · 中牟校区', contact: '微信 xiaoman_2024',
  });
  const other = await repo.users.create({
    username: 'azhe', nickname: '阿哲',
    password: auth.hashPassword('123456'),
    campus: '郑州工商学院 · 中牟校区', contact: 'QQ 100200300',
  });
  const owners = [demo, other];

  const created = [];
  for (const item of PRODUCTS) {
    const product = await repo.products.create({
      ownerId: owners[item.owner].id,
      title: item.title,
      price: item.price,
      description: item.description,
      category: item.category,
      images: item.images,
    });
    if (item.views) {
      // 让演示数据看起来有浏览记录
      await repo.products.incrementViews(product.id);
    }
    if (item.status && item.status !== 'on') {
      await repo.products.updateStatus(product.id, owners[item.owner].id, item.status);
    }
    created.push(product);
  }

  await repo.messages.create({
    productId: created[0].id, fromUserId: other.id,
    content: '同学你好，电池健康是 92% 吗？能不能便宜一点，1400 我今晚就可以来拿。',
    author: { id: other.id, nickname: other.nickname },
  });
  await repo.messages.create({
    productId: created[0].id, fromUserId: demo.id,
    content: '是的 92%，1400 有点低了，1500 可以送你一个保护壳，晚上八点后在宿舍楼下交易。',
    author: { id: demo.id, nickname: demo.nickname },
  });

  console.log(`已写入 ${created.length} 件商品和 2 条留言。演示账号 demo / 123456`);
}

main().catch((err) => {
  console.error('写入失败：', err.message);
  process.exit(1);
});
