'use strict';
const http = require('node:http');
const config = require('./src/config');
const { handleApi } = require('./src/api');
const { serveStatic } = require('./src/static');
const repo = require('./src/repo');

const PORT = config.PORT;
const HOST = config.HOST;

// 本地 JSON 模式才写入演示数据；Supabase 模式请按 README 执行 seed 脚本或自行注册
if (repo.mode === 'json') {
  require('./src/seed').seedIfEmpty();
}

const server = http.createServer(async (req, res) => {
  const startedAt = Date.now();
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    res.writeHead(400);
    return res.end('Bad Request');
  }

  res.on('finish', () => {
    console.log(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - startedAt}ms`);
  });

  try {
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (err) {
    console.error('[server]', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '服务器内部错误' }));
    } else {
      res.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  const mode = repo.mode === 'supabase' ? 'Supabase' : '本地 JSON';
  console.log(`\n  校园集市已启动 → http://localhost:${PORT}`);
  console.log(`  数据存储：${mode}\n`);
});

process.on('SIGINT', () => server.close(() => process.exit(0)));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
