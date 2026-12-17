'use strict';
/**
 * 本地模拟 Vercel 运行环境：把 /api/* 交给 api/[...slug].js 处理。
 * 用法：node test/vercel-mock.cjs 然后访问 http://localhost:4100
 */
const http = require('node:http');
const handler = require('../api/[...slug].js');

const PORT = Number(process.env.PORT) || 4100;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);
  // Vercel 给 catch-all 注入的 slug
  req.query = {};
  if (parts[0] === 'api' && parts.length > 1) req.query.slug = parts.slice(1);
  handler(req, res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`vercel mock → http://localhost:${PORT}`);
});
