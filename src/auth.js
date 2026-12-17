'use strict';
const crypto = require('node:crypto');
const repo = require('./repo');

const SESSION_TTL = 7 * 24 * 3600 * 1000; // 7 天
const COOKIE_NAME = 'sid';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(password, salt, 64);
  const expect = Buffer.from(hash, 'hex');
  return calc.length === expect.length && crypto.timingSafeEqual(calc, expect);
}

/** 兼容两种驱动的密码字段：本地 JSON 用 password，Supabase 用 password_hash */
const passwordOf = (user) => user?.passwordHash || user?.password || '';

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    campus: user.campus || '',
    contact: user.contact || '',
    createdAt: user.createdAt,
  };
}

async function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  await repo.sessions.create({ token, userId, expiresAt: Date.now() + SESSION_TTL });
  return token;
}

async function destroySession(token) {
  if (!token) return;
  await repo.sessions.delete(token);
}

async function currentUser(req) {
  const token = parseCookies(req)[COOKIE_NAME];
  if (!token) return null;
  const session = await repo.sessions.find(token);
  if (!session) return null;
  const user = await repo.users.findById(session.userId);
  return publicUser(user);
}

// 线上（Vercel）强制 https，Cookie 带上 Secure；本地 http 调试不加
const COOKIE_SECURE = process.env.VERCEL ? '; Secure' : '';

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=${token}; Path=/; HttpOnly${COOKIE_SECURE}; SameSite=Lax; Max-Age=${SESSION_TTL / 1000}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly${COOKIE_SECURE}; SameSite=Lax; Max-Age=0`);
}

module.exports = {
  hashPassword, verifyPassword, passwordOf,
  createSession, destroySession, currentUser,
  setSessionCookie, clearSessionCookie, parseCookies, publicUser,
  COOKIE_NAME,
};
