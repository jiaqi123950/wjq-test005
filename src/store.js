'use strict';
/**
 * 极简 JSON 数据库：内存对象 + 原子落盘（tmp + rename）
 * 生产环境可整体替换为 MySQL / PostgreSQL / MongoDB，接口保持一致即可。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const EMPTY = { users: [], products: [], messages: [], sessions: [] };

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

let db = read();

function read() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...structuredClone(EMPTY), ...parsed };
  } catch {
    return structuredClone(EMPTY);
  }
}

let pending = false;
function save() {
  if (pending) return;
  pending = true;
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
  pending = false;
}

const uid = (prefix) => prefix + '_' + crypto.randomBytes(8).toString('hex');

/** 保存 base64 图片到 data/uploads，返回可访问的相对路径 */
function saveImage(dataUrl) {
  const matched = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl || '');
  if (!matched) return null;
  const ext = matched[1] === 'jpeg' ? 'jpg' : matched[1];
  const buffer = Buffer.from(matched[2].replace(/\s/g, ''), 'base64');
  if (buffer.length > 4 * 1024 * 1024) {
    const err = new Error('单张图片不能超过 4MB');
    err.status = 400;
    throw err;
  }
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buffer);
  return `/uploads/${name}`;
}

module.exports = { db, save, uid, saveImage, DATA_DIR, UPLOAD_DIR };
