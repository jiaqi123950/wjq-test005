'use strict';
/**
 * 配置读取：优先读环境变量，其次读项目根目录 .env
 * 不引入 dotenv，保持零依赖（Supabase SDK 除外）。
 */
const fs = require('node:fs');
const path = require('node:path');

const ENV_FILE = path.join(__dirname, '..', '.env');
if (fs.existsSync(ENV_FILE)) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx < 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const SUPABASE_BUCKET = process.env.SUPABASE_BUCKET || 'product-images';

// Vercel 的单次请求体上限是 4.5MB，留点余量；本地自建服务可以放宽
const MAX_BODY = Number(process.env.MAX_BODY_BYTES)
  || (process.env.VERCEL ? 3.6 * 1024 * 1024 : 30 * 1024 * 1024);

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  HOST: process.env.HOST || '0.0.0.0',
  SUPABASE_URL,
  SUPABASE_SERVICE_KEY,
  SUPABASE_BUCKET,
  MAX_BODY,
  IS_SERVERLESS: Boolean(process.env.VERCEL),
  // 两项都配齐才启用 Supabase，否则回落到本地 JSON 存储
  useSupabase: Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY),
};
