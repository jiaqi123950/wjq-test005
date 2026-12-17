'use strict';
const repo = require('./repo');
const auth = require('./auth');
const config = require('./config');

const CATEGORIES = [
  { id: 'digital', name: '数码电子', icon: '💻' },
  { id: 'book', name: '教材书籍', icon: '📚' },
  { id: 'life', name: '生活用品', icon: '🧺' },
  { id: 'sport', name: '运动户外', icon: '🏀' },
  { id: 'fashion', name: '服饰美妆', icon: '👟' },
  { id: 'other', name: '其他', icon: '✨' },
];
const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const STATUSES = ['on', 'sold', 'off'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit = config.MAX_BODY) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, '提交内容过大，请少放几张图片或换小图后重试'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, '请求格式有误'));
      }
    });
    req.on('error', reject);
  });
}

const str = (v) => (typeof v === 'string' ? v.trim() : '');

async function requireLogin(req) {
  const user = await auth.currentUser(req);
  if (!user) throw new HttpError(401, '请先登录');
  return user;
}

/* ------------------------------- 数据塑形 ------------------------------- */

function shapeProduct(product, viewerId) {
  if (!product) return null;
  const category = CATEGORY_MAP[product.category] || CATEGORY_MAP.other;
  return {
    ...product,
    categoryName: category.name,
    categoryIcon: category.icon,
    isOwner: viewerId === product.ownerId,
    seller: product.seller
      ? {
          id: product.seller.id,
          nickname: product.seller.nickname,
          campus: product.seller.campus || '',
          // 联系方式只对登录用户展示
          contact: viewerId ? product.seller.contact || '' : '',
        }
      : null,
  };
}

/* --------------------------------- 路由 --------------------------------- */

async function handleApi(req, res, url) {
  const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const method = req.method;

  try {
    const viewer = await auth.currentUser(req);

    // ---------- 基础信息 ----------
    if (path === '/categories' && method === 'GET') {
      return send(res, 200, { categories: CATEGORIES });
    }

    if (path === '/health' && method === 'GET') {
      const detail = typeof repo.health === 'function' ? await repo.health() : { ok: true };
      return send(res, 200, {
        mode: repo.mode,
        serverless: config.IS_SERVERLESS,
        env: {
          SUPABASE_URL: Boolean(config.SUPABASE_URL),
          SUPABASE_SERVICE_ROLE_KEY: Boolean(config.SUPABASE_SERVICE_KEY),
        },
        ...detail,
      });
    }

    // ---------- 注册 / 登录 ----------
    if (path === '/auth/register' && method === 'POST') {
      const body = await readBody(req);
      const username = str(body.username);
      const password = str(body.password);
      const nickname = str(body.nickname) || username;

      if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
        throw new HttpError(400, '账号需为 3-20 位字母、数字或下划线');
      }
      if (password.length < 6) throw new HttpError(400, '密码至少 6 位');
      if (nickname.length > 20) throw new HttpError(400, '昵称最多 20 个字');

      const existed = await repo.users.findByUsername(username);
      if (existed) throw new HttpError(409, '该账号已被注册');

      const user = await repo.users.create({
        username,
        nickname,
        password: auth.hashPassword(password),
        campus: str(body.campus).slice(0, 30),
        contact: str(body.contact).slice(0, 50),
      });

      auth.setSessionCookie(res, await auth.createSession(user.id));
      return send(res, 201, { user: auth.publicUser(user) });
    }

    if (path === '/auth/login' && method === 'POST') {
      const body = await readBody(req);
      const username = str(body.username);
      const password = str(body.password);
      const user = await repo.users.findByUsername(username);
      if (!user || !auth.verifyPassword(password, auth.passwordOf(user))) {
        throw new HttpError(401, '账号或密码不正确');
      }
      auth.setSessionCookie(res, await auth.createSession(user.id));
      return send(res, 200, { user: auth.publicUser(user) });
    }

    if (path === '/auth/logout' && method === 'POST') {
      await auth.destroySession(auth.parseCookies(req)[auth.COOKIE_NAME]);
      auth.clearSessionCookie(res);
      return send(res, 200, { ok: true });
    }

    if (path === '/auth/me' && method === 'GET') {
      return send(res, 200, { user: viewer });
    }

    // ---------- 商品列表 ----------
    if (path === '/products' && method === 'GET') {
      const q = str(url.searchParams.get('q'));
      const category = str(url.searchParams.get('category'));
      const sort = str(url.searchParams.get('sort')) || 'new';
      const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
      const pageSize = Math.min(48, Math.max(1, Number(url.searchParams.get('pageSize')) || 12));

      const result = await repo.products.list({
        q,
        category: CATEGORY_MAP[category] ? category : '',
        sort,
        page,
        pageSize,
      });
      return send(res, 200, {
        ...result,
        items: result.items.map((p) => shapeProduct(p, viewer?.id)),
      });
    }

    // ---------- 发布商品 ----------
    if (path === '/products' && method === 'POST') {
      const me = await requireLogin(req);
      const body = await readBody(req);
      const title = str(body.title);
      const description = str(body.description);
      const category = str(body.category);
      const price = Number(body.price);
      const images = Array.isArray(body.images) ? body.images.slice(0, 6) : [];

      if (title.length < 2 || title.length > 40) throw new HttpError(400, '标题需 2-40 个字');
      if (!Number.isFinite(price) || price < 0 || price > 999999) {
        throw new HttpError(400, '请填写正确的价格');
      }
      if (description.length < 5 || description.length > 2000) {
        throw new HttpError(400, '描述需 5-2000 个字');
      }
      if (!CATEGORY_MAP[category]) throw new HttpError(400, '请选择商品分类');

      const savedImages = [];
      for (const img of images) {
        if (typeof img !== 'string') continue;
        if (img.startsWith('http://') || img.startsWith('https://')) {
          savedImages.push(img); // 已是外链（Supabase Storage 公开地址）
          continue;
        }
        if (img.startsWith('/uploads/') || img.startsWith('/seed/')) {
          savedImages.push(img);
          continue;
        }
        const saved = await repo.saveImage(img);
        if (saved) savedImages.push(saved);
      }

      const product = await repo.products.create({
        ownerId: me.id,
        title,
        price: Math.round(price * 100) / 100,
        description,
        category,
        images: savedImages,
      });
      return send(res, 201, { product: shapeProduct(product, me.id) });
    }

    // ---------- 我的发布 ----------
    if (path === '/my/products' && method === 'GET') {
      const me = await requireLogin(req);
      const items = await repo.products.listByOwner(me.id);
      return send(res, 200, { items: items.map((p) => shapeProduct(p, me.id)) });
    }

    // ---------- 商品详情 ----------
    const detailMatch = path.match(/^\/products\/([\w-]+)$/);
    if (detailMatch && method === 'GET') {
      const product = await repo.products.findById(detailMatch[1]);
      if (!product) throw new HttpError(404, '商品不存在或已被删除');
      if (product.status === 'off' && product.ownerId !== viewer?.id) {
        throw new HttpError(404, '商品已下架');
      }
      await repo.products.incrementViews(product.id);
      product.views = (product.views || 0) + 1;
      return send(res, 200, { product: shapeProduct(product, viewer?.id) });
    }

    // ---------- 留言咨询 ----------
    const msgMatch = path.match(/^\/products\/([\w-]+)\/messages$/);
    if (msgMatch && method === 'GET') {
      const product = await repo.products.findById(msgMatch[1]);
      if (!product) throw new HttpError(404, '商品不存在');
      const messages = await repo.messages.listByProduct(product.id);
      return send(res, 200, {
        messages: messages.map((m) => ({ ...m, isSeller: m.fromUserId === product.ownerId })),
      });
    }

    if (msgMatch && method === 'POST') {
      const me = await requireLogin(req);
      const product = await repo.products.findById(msgMatch[1]);
      if (!product) throw new HttpError(404, '商品不存在');
      const body = await readBody(req, 64 * 1024);
      const content = str(body.content);
      if (!content) throw new HttpError(400, '留言内容不能为空');
      if (content.length > 500) throw new HttpError(400, '留言最多 500 个字');

      const message = await repo.messages.create({
        productId: product.id,
        fromUserId: me.id,
        content,
        author: { id: me.id, nickname: me.nickname },
      });
      return send(res, 201, {
        message: { ...message, isSeller: me.id === product.ownerId },
      });
    }

    // ---------- 售出 / 下架 / 重新上架 ----------
    const statusMatch = path.match(/^\/products\/([\w-]+)\/status$/);
    if (statusMatch && method === 'PATCH') {
      const me = await requireLogin(req);
      const body = await readBody(req, 64 * 1024);
      const status = str(body.status);
      if (!STATUSES.includes(status)) throw new HttpError(400, '状态不合法');

      const result = await repo.products.updateStatus(statusMatch[1], me.id, status);
      if (result.error === 'not_found') throw new HttpError(404, '商品不存在');
      if (result.error === 'forbidden') throw new HttpError(403, '只能操作自己发布的商品');
      return send(res, 200, { product: shapeProduct(result.product, me.id) });
    }

    throw new HttpError(404, '接口不存在');
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('[api]', err);
    const message = status >= 500
      ? (repo.mode === 'supabase' ? `服务端错误：${err.message}` : '服务器内部错误')
      : err.message;
    return send(res, status, { error: message });
  }
}

module.exports = { handleApi, CATEGORIES };
