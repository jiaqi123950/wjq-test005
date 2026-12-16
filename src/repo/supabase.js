'use strict';
/**
 * Supabase 数据驱动：Postgres 存业务数据，Storage 存商品图片。
 * 需要在 .env 里配置 SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY，并先执行 supabase/schema.sql。
 * service_role key 只在服务端使用，绝不能下发到浏览器。
 */
const crypto = require('node:crypto');
const config = require('../config');

let client = null;
function supabase() {
  if (!client) {
    let createClient;
    try {
      ({ createClient } = require('@supabase/supabase-js'));
    } catch {
      throw new Error('缺少依赖：请先执行 npm install（需要 @supabase/supabase-js）');
    }
    client = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

const ts = (value) => (value ? Date.parse(value) : Date.now());

function rowToProduct(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    price: Number(row.price),
    description: row.description,
    category: row.category,
    images: row.images || [],
    status: row.status,
    views: row.views || 0,
    createdAt: ts(row.created_at),
    updatedAt: ts(row.updated_at),
    seller: {
      id: row.owner_id,
      nickname: row.seller_nickname || '已注销用户',
      campus: row.seller_campus || '',
      contact: row.seller_contact || '',
    },
    messageCount: Number(row.message_count || 0),
  };
}

function rowToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    nickname: row.nickname,
    passwordHash: row.password_hash,
    campus: row.campus || '',
    contact: row.contact || '',
    createdAt: ts(row.created_at),
  };
}

function rowToMessage(row) {
  return {
    id: row.id,
    productId: row.product_id,
    fromUserId: row.from_user_id,
    content: row.content,
    createdAt: ts(row.created_at),
    author: { id: row.from_user_id, nickname: row.author_nickname || '已注销用户' },
  };
}

/** 关键词里的 or 语法字符需要清掉，避免破坏 PostgREST 过滤器 */
const cleanKeyword = (q) => String(q).replace(/[,()*%\\]/g, ' ').trim();

module.exports = {
  mode: 'supabase',

  users: {
    async findByUsername(username) {
      const { data, error } = await supabase()
        .from('users').select('*').ilike('username', username).limit(1).maybeSingle();
      if (error) throw error;
      return rowToUser(data);
    },
    async findById(id) {
      const { data, error } = await supabase()
        .from('users').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return rowToUser(data);
    },
    async create(user) {
      const { data, error } = await supabase()
        .from('users')
        .insert({
          username: user.username,
          nickname: user.nickname,
          password_hash: user.password,
          campus: user.campus,
          contact: user.contact,
        })
        .select('*')
        .single();
      if (error) {
        if (error.code === '23505') {
          const err = new Error('该账号已被注册');
          err.status = 409;
          throw err;
        }
        throw error;
      }
      return rowToUser(data);
    },
  },

  sessions: {
    async create({ token, userId, expiresAt }) {
      await supabase().from('sessions').delete().lt('expires_at', new Date().toISOString());
      const { error } = await supabase()
        .from('sessions')
        .insert({ token, user_id: userId, expires_at: new Date(expiresAt).toISOString() });
      if (error) throw error;
    },
    async find(token) {
      const { data, error } = await supabase()
        .from('sessions').select('*').eq('token', token).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return Date.parse(data.expires_at) > Date.now() ? { token: data.token, userId: data.user_id } : null;
    },
    async delete(token) {
      const { error } = await supabase().from('sessions').delete().eq('token', token);
      if (error) throw error;
    },
  },

  products: {
    async list({ q, category, sort = 'new', page = 1, pageSize = 12 }) {
      let query = supabase()
        .from('products_view')
        .select('*', { count: 'exact' })
        .neq('status', 'off');

      if (category) query = query.eq('category', category);
      const kw = cleanKeyword(q || '');
      if (kw) query = query.or(`title.ilike.%${kw}%,description.ilike.%${kw}%`);

      if (sort === 'price-asc') query = query.order('price', { ascending: true });
      else if (sort === 'price-desc') query = query.order('price', { ascending: false });
      else if (sort === 'hot') query = query.order('views', { ascending: false });
      query = query.order('created_at', { ascending: false });

      const from = (page - 1) * pageSize;
      query = query.range(from, from + pageSize - 1);

      const { data, error, count } = await query;
      if (error) throw error;
      return {
        items: (data || []).map(rowToProduct),
        total: count ?? (data || []).length,
        page,
        pageSize,
        hasMore: from + pageSize < (count ?? 0),
      };
    },

    async findById(id) {
      const { data, error } = await supabase()
        .from('products_view').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? rowToProduct(data) : null;
    },

    async listByOwner(ownerId) {
      const { data, error } = await supabase()
        .from('products_view').select('*').eq('owner_id', ownerId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []).map(rowToProduct);
    },

    async create(product) {
      const { data, error } = await supabase()
        .from('products')
        .insert({
          title: product.title,
          price: product.price,
          description: product.description,
          category: product.category,
          images: product.images,
          status: product.status,
          owner_id: product.ownerId,
        })
        .select('id')
        .single();
      if (error) throw error;
      return this.findById(data.id);
    },

    async updateStatus(id, ownerId, status) {
      const { data, error } = await supabase()
        .from('products')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id).eq('owner_id', ownerId)
        .select('id');
      if (error) throw error;
      if (!data || !data.length) {
        const exists = await this.findById(id);
        return { error: exists ? 'forbidden' : 'not_found' };
      }
      return { product: await this.findById(id) };
    },

    async incrementViews(id) {
      const { error } = await supabase().rpc('increment_product_views', { pid: id });
      if (error) console.error('[views]', error.message);
    },
  },

  messages: {
    async listByProduct(productId) {
      const { data, error } = await supabase()
        .from('messages_view').select('*').eq('product_id', productId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data || []).map(rowToMessage);
    },

    async create(message) {
      const { data, error } = await supabase()
        .from('messages')
        .insert({
          product_id: message.productId,
          from_user_id: message.fromUserId,
          content: message.content,
        })
        .select('*')
        .single();
      if (error) throw error;
      return {
        id: data.id,
        productId: data.product_id,
        fromUserId: data.from_user_id,
        content: data.content,
        createdAt: ts(data.created_at),
        author: message.author || { id: message.fromUserId, nickname: '' },
      };
    },
  },

  /** 图片上传到 Supabase Storage，返回公开 URL */
  async saveImage(dataUrl) {
    const matched = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl || '');
    if (!matched) return null;

    const ext = matched[1] === 'jpeg' ? 'jpg' : matched[1];
    const mime = `image/${matched[1] === 'jpg' ? 'jpeg' : matched[1]}`;
    const buffer = Buffer.from(matched[2].replace(/\s/g, ''), 'base64');
    if (buffer.length > 4 * 1024 * 1024) {
      const err = new Error('单张图片不能超过 4MB');
      err.status = 400;
      throw err;
    }

    const path = `${new Date().toISOString().slice(0, 10)}/${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const { error } = await supabase()
      .storage.from(config.SUPABASE_BUCKET)
      .upload(path, buffer, { contentType: mime, upsert: false });
    if (error) throw new Error(`图片上传失败：${error.message}`);

    const { data } = supabase().storage.from(config.SUPABASE_BUCKET).getPublicUrl(path);
    return data.publicUrl;
  },

  /** 部署自检：验证表和视图是否就绪 */
  async health() {
    const checks = [];
    for (const [name, table] of [['users', 'users'], ['products', 'products'], ['messages', 'messages'], ['视图', 'products_view']]) {
      const { error } = await supabase().from(table).select('*', { count: 'exact', head: true });
      checks.push({ name, ok: !error, error: error?.message });
    }
    return { ok: checks.every((c) => c.ok), checks, bucket: config.SUPABASE_BUCKET };
  },
};
