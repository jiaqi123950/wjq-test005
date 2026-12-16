const BASE = process.env.BASE || 'http://localhost:3000';
let cookie = '';
const results = [];

function log(name, ok, extra = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
}

async function call(path, { method = 'GET', body, auth = true } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(auth && cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.getSetCookie?.() || [];
  if (setCookie.length) cookie = setCookie[0].split(';')[0];
  let data = {};
  try { data = await res.json(); } catch { /* ignore */ }
  return { status: res.status, data };
}

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  const health = await call('/api/health');
  log('健康检查', health.status === 200 && health.data.ok, `mode=${health.data.mode}`);

  const cats = await call('/api/categories');
  log('分类接口', cats.status === 200 && cats.data.categories.length === 6);

  const name = 'tester' + Date.now().toString(36).slice(-4);
  const reg = await call('/api/auth/register', {
    method: 'POST',
    body: { username: name, password: '123456', nickname: '测试同学', campus: '3 号楼', contact: 'wx test' },
  });
  log('注册', reg.status === 201 && reg.data.user?.nickname === '测试同学', reg.data.error || '');

  const me = await call('/api/auth/me');
  log('会话保持', me.data.user?.username === name);

  const pub = await call('/api/products', {
    method: 'POST',
    body: { title: '测试商品 台灯', price: 29.9, category: 'life', description: '这是一个用于测试的描述文本，功能完好', images: [PNG] },
  });
  const pid = pub.data.product?.id;
  log('发布商品（含图片）', pub.status === 201 && Boolean(pid), pub.data.error || '');
  log('图片已保存', Boolean(pub.data.product?.images?.[0]), pub.data.product?.images?.[0] || '');

  const list = await call('/api/products?q=' + encodeURIComponent('台灯'), { auth: false });
  log('搜索列表', list.status === 200 && list.data.items.some((p) => p.id === pid));

  const detail = await call('/api/products/' + pid);
  log('商品详情+浏览数', detail.status === 200 && detail.data.product.views >= 1, 'views=' + detail.data.product?.views);
  log('卖家联系方式对登录可见', Boolean(detail.data.product.seller.contact));
  const anonDetail = await call('/api/products/' + pid, { auth: false });
  log('未登录隐藏联系方式', anonDetail.data.product.seller.contact === '', JSON.stringify(anonDetail.data.product.seller.contact));

  const msg = await call(`/api/products/${pid}/messages`, { method: 'POST', body: { content: '能便宜点吗？' } });
  log('发表留言', msg.status === 201);
  const msgs = await call(`/api/products/${pid}/messages`, { auth: false });
  log('留言列表', msgs.status === 200 && msgs.data.messages.length === 1 && msgs.data.messages[0].isSeller === true);

  const mine = await call('/api/my/products');
  log('我的发布', mine.status === 200 && mine.data.items.some((p) => p.id === pid));

  const sold = await call(`/api/products/${pid}/status`, { method: 'PATCH', body: { status: 'sold' } });
  log('标记售出', sold.status === 200 && sold.data.product.status === 'sold');
  const off = await call(`/api/products/${pid}/status`, { method: 'PATCH', body: { status: 'off' } });
  log('下架', off.status === 200 && off.data.product.status === 'off');
  const hidden = await call('/api/products/' + pid, { auth: false });
  log('已下架对外 404', hidden.status === 404);
  const back = await call(`/api/products/${pid}/status`, { method: 'PATCH', body: { status: 'on' } });
  log('重新上架', back.status === 200 && back.data.product.status === 'on');

  const anonPublish = await fetch(BASE + '/api/products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'aa', price: 1, category: 'life', description: '12345' }),
  });
  log('未登录不能发布', anonPublish.status === 401);

  const badLogin = await call('/api/auth/login', { method: 'POST', body: { username: name, password: 'wrongpass' } });
  log('错误密码被拒', badLogin.status === 401);

  const out = await call('/api/auth/logout', { method: 'POST' });
  const afterLogout = await call('/api/auth/me');
  log('退出登录', out.status === 200 && afterLogout.data.user === null);

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('测试异常：', err);
  process.exit(1);
});
