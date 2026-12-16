'use strict';
/** 本地 JSON 数据驱动：不配置 Supabase 时使用，方便离线开发和演示 */
const store = require('../store');

const { db, save } = store;

function toProduct(p) {
  const seller = db.users.find((u) => u.id === p.ownerId) || {};
  return {
    id: p.id,
    ownerId: p.ownerId,
    title: p.title,
    price: Number(p.price),
    description: p.description,
    category: p.category,
    images: p.images || [],
    status: p.status,
    views: p.views || 0,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    seller: {
      id: seller.id || p.ownerId,
      nickname: seller.nickname || '已注销用户',
      campus: seller.campus || '',
      contact: seller.contact || '',
    },
    messageCount: db.messages.filter((m) => m.productId === p.id).length,
  };
}

const SORTERS = {
  new: (a, b) => b.createdAt - a.createdAt,
  'price-asc': (a, b) => a.price - b.price || b.createdAt - a.createdAt,
  'price-desc': (a, b) => b.price - a.price || b.createdAt - a.createdAt,
  hot: (a, b) => (b.views || 0) - (a.views || 0) || b.createdAt - a.createdAt,
};

module.exports = {
  mode: 'json',

  users: {
    async findByUsername(username) {
      return db.users.find((u) => u.username.toLowerCase() === String(username).toLowerCase()) || null;
    },
    async findById(id) {
      return db.users.find((u) => u.id === id) || null;
    },
    async create(input) {
      const user = {
        id: store.uid('u'),
        createdAt: Date.now(),
        ...input,
      };
      db.users.push(user);
      save();
      return user;
    },
  },

  sessions: {
    async create({ token, userId, expiresAt }) {
      db.sessions = db.sessions.filter((s) => s.expiresAt > Date.now());
      db.sessions.push({ token, userId, expiresAt });
      save();
    },
    async find(token) {
      const session = db.sessions.find((s) => s.token === token);
      if (!session) return null;
      return session.expiresAt > Date.now() ? session : null;
    },
    async delete(token) {
      db.sessions = db.sessions.filter((s) => s.token !== token);
      save();
    },
  },

  products: {
    async list({ q, category, sort = 'new', page = 1, pageSize = 12 }) {
      let items = db.products.filter((p) => p.status !== 'off');
      if (category) items = items.filter((p) => p.category === category);
      if (q) {
        const kw = q.toLowerCase();
        items = items.filter((p) => `${p.title} ${p.description}`.toLowerCase().includes(kw));
      }
      items.sort(SORTERS[sort] || SORTERS.new);
      const total = items.length;
      const start = (page - 1) * pageSize;
      return {
        items: items.slice(start, start + pageSize).map(toProduct),
        total,
        page,
        pageSize,
        hasMore: start + pageSize < total,
      };
    },

    async findById(id) {
      const p = db.products.find((x) => x.id === id);
      return p ? toProduct(p) : null;
    },

    async listByOwner(ownerId) {
      return db.products
        .filter((p) => p.ownerId === ownerId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(toProduct);
    },

    async create(input) {
      const now = Date.now();
      const product = {
        id: store.uid('p'),
        views: 0,
        status: 'on',
        ...input,
        createdAt: now,
        updatedAt: now,
      };
      db.products.unshift(product);
      save();
      return toProduct(product);
    },

    async updateStatus(id, ownerId, status) {
      const product = db.products.find((p) => p.id === id);
      if (!product) return { error: 'not_found' };
      if (product.ownerId !== ownerId) return { error: 'forbidden' };
      product.status = status;
      product.updatedAt = Date.now();
      save();
      return { product: toProduct(product) };
    },

    async incrementViews(id) {
      const product = db.products.find((p) => p.id === id);
      if (!product) return;
      product.views = (product.views || 0) + 1;
      save();
    },
  },

  messages: {
    async listByProduct(productId) {
      return db.messages
        .filter((m) => m.productId === productId)
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((m) => {
          const author = db.users.find((u) => u.id === m.fromUserId) || {};
          return {
            id: m.id,
            productId: m.productId,
            fromUserId: m.fromUserId,
            content: m.content,
            createdAt: m.createdAt,
            author: { id: m.fromUserId, nickname: author.nickname || '已注销用户' },
          };
        });
    },

    async create(input) {
      const message = {
        id: store.uid('m'),
        createdAt: Date.now(),
        ...input,
      };
      delete message.author;
      db.messages.push(message);
      save();
      return message;
    },
  },

  /** 本地模式下图片落盘 */
  async saveImage(dataUrl) {
    return store.saveImage(dataUrl);
  },
};
