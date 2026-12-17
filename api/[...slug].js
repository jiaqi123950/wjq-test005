'use strict';
/**
 * Vercel Serverless 入口（catch-all：/api/* 全走这里）
 *
 * Vercel 的函数是「一次请求一个进程、文件系统只读」，所以：
 *  - 复用 src/api.js 的业务逻辑，不写第二套接口
 *  - 数据必须落在 Supabase（本地 JSON 会写盘，线上直接失败）
 *  - 图片走 Supabase Storage（src/repo/supabase.js 已实现）
 */
const config = require('../src/config');
const { handleApi } = require('../src/api');

/** 还原原始请求 URL；req.url 被改写时用 Vercel 注入的 slug 兜底 */
function buildUrl(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const url = new URL(req.url || '/api', `${proto}://${host}`);

  if (!url.pathname.startsWith('/api')) {
    const raw = req.query && req.query.slug;
    const seg = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
    url.pathname = `/api${seg.length ? `/${seg.map(encodeURIComponent).join('/')}` : ''}`;
  }
  return url;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

module.exports = async (req, res) => {
  let url;
  try {
    url = buildUrl(req);
  } catch {
    return sendJson(res, 400, { error: '请求地址不合法' });
  }

  const isHealth = url.pathname === '/api/health';

  // 线上只读文件系统：没配 Supabase 的话，任何写操作都会失败，提前给一句人话
  if (process.env.VERCEL && !config.useSupabase && !isHealth) {
    return sendJson(res, 503, {
      error: '服务还没连上数据库：请在 Vercel 项目的 Settings → Environment Variables 里配置 SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY，保存后 Redeploy 一次。',
      mode: 'json',
      hint: '访问 /api/health 可以看到缺哪一项',
    });
  }

  try {
    await handleApi(req, res, url);
  } catch (err) {
    console.error('[vercel]', err);
    if (!res.headersSent) sendJson(res, 500, { error: '服务器内部错误' });
    else res.end();
  }
};
