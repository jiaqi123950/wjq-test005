# 校园集市 · 校园二手交易平台

一个可以直接运行的校园二手交易平台：注册登录、发布闲置、商品列表与详情、留言咨询、我的发布（标记售出 / 下架 / 重新上架）。**不含在线支付**，交易由买卖双方当面完成。

- 后端 Node.js（原生 http），前端原生 HTML/CSS/JS 单页应用，无需构建
- 数据层可切换：**配置了 Supabase 就走 Postgres + Storage，没配置就回落到本地 JSON**，两种模式接口完全一致
- 图片在生产模式下上传到 Supabase Storage，本地模式落盘到 `data/uploads/`

## 一、本地跑起来（不需要 Supabase）

```bash
cd campus-market
npm install        # 只装 @supabase/supabase-js，本地模式其实用不到
node server.js     # 打开 http://localhost:3000
```

首次启动会自动写入 7 件示例商品和 2 条留言，演示账号 `demo` / `123456`（另有 `azhe` / `123456`）。
数据存在 `data/db.json`，删掉它和 `data/uploads/` 里的文件再启动，就回到初始状态。

> 没有 `.env` 时启动日志会显示 `数据存储：本地 JSON`。

## 二、切换到 Supabase

### 1. 建项目 + 建表

1. 打开 [supabase.com](https://supabase.com) 新建一个项目（免费额度足够用）。
2. 进入 **SQL Editor**，把 [`supabase/schema.sql`](supabase/schema.sql) 整段粘进去执行。
   脚本会创建 `users / sessions / products / messages` 四张表、`products_view / messages_view` 两个视图、浏览量自增函数、Storage 桶 `product-images`，并把 `anon` 的权限全部收回——业务表只允许服务端访问。

### 2. 配置环境变量

到 **Project Settings → API** 复制 Project URL 和 `service_role` key：

```bash
cp .env.example .env
# 编辑 .env
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...
SUPABASE_BUCKET=product-images
```

`service_role` key 拥有绕过 RLS 的权限，**只能放在服务端环境变量里**，绝不能出现在前端代码或公开仓库中。

### 3. 启动并自检

```bash
node server.js
curl http://localhost:3000/api/health
# {"mode":"supabase","ok":true,"checks":[...]}
```

`ok: true` 说明表、视图都建好了。想预置演示数据：`npm run seed`（会写入同样的 7 件商品和 2 条留言）。

启动日志出现 `数据存储：Supabase` 就说明已经切过去了，此时前端页面、接口行为与本地模式完全一致。

## 三、部署（拿一个公网地址）

项目自带 `Dockerfile`，任何支持 Node 的平台都能跑，关键是配好环境变量。

**Render（最省事）**

1. 把项目推到 GitHub，在 Render 选 **New → Web Service**，关联仓库。
2. Build Command：`npm install`；Start Command：`node server.js`。
3. 在 Environment 里加 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`（`PORT` 平台会自动注入）。
4. 部署完成后拿到 `https://xxx.onrender.com`，直接能用。

**Railway / Fly.io / 自己的服务器**：都支持 Docker，`docker build -t campus-market .` 后带上环境变量跑即可。

**Vercel** 需要把 `server.js` 改写成 Serverless 入口，当前版本没有内置适配，建议先用上面两种。

部署后建议补两件事：给 Cookie 加 `Secure`（HTTPS 下）、在 Supabase 里给 Storage 桶设个体积上限。

## 功能清单

| 模块 | 说明 |
| --- | --- |
| 注册 / 登录 | 账号密码注册，scrypt 加盐哈希；服务端 Session 表 + HttpOnly Cookie（7 天） |
| 发布商品 | 标题、价格、描述、分类（6 类）、最多 6 张图；前端压到 1280px 再上传 |
| 商品列表 | 关键词搜索（标题 + 描述）、分类筛选、排序（最新/价格升降/最多浏览）、分页 |
| 商品详情 | 多图切换、浏览量自增、卖家信息与联系方式（登录后可见） |
| 留言咨询 | 公开留言板，卖家留言带「卖家」标识 |
| 我的发布 | 全部 / 在售 / 已售出 / 已下架 分组，标记售出、下架、重新上架 |
| 权限控制 | 只能操作自己发布的商品；已下架商品对外 404 |

## 目录结构

```
campus-market/
├── server.js                # HTTP 入口：路由分发、静态资源
├── src/
│   ├── config.js            # 读取 .env，决定用 Supabase 还是本地 JSON
│   ├── api.js               # 所有 /api/* 接口与校验
│   ├── auth.js              # 密码哈希、Session、Cookie
│   ├── repo/
│   │   ├── index.js         # 按配置选择驱动
│   │   ├── json.js          # 本地 JSON 驱动
│   │   └── supabase.js      # Supabase 驱动（Postgres + Storage）
│   ├── store.js             # 本地模式的 JSON 存储
│   ├── static.js            # 静态文件服务
│   ├── seed.js              # 本地模式演示数据
│   └── seed-supabase.js     # 向 Supabase 写入演示数据（npm run seed）
├── supabase/schema.sql      # 建表 / 视图 / 权限 / Storage 桶
├── public/                  # 前端（index.html / css / js / seed 图片）
├── Dockerfile
└── .env.example
```

## 接口一览

| 方法 | 路径 | 说明 | 需登录 |
| --- | --- | --- | --- |
| GET | `/api/health` | 数据源自检（模式 + 表是否就绪） | 否 |
| GET | `/api/categories` | 分类列表 | 否 |
| POST | `/api/auth/register` | 注册（username / password / nickname / campus / contact） | 否 |
| POST | `/api/auth/login` | 登录 | 否 |
| POST | `/api/auth/logout` | 退出 | 是 |
| GET | `/api/auth/me` | 当前用户 | 否 |
| GET | `/api/products?q=&category=&sort=&page=&pageSize=` | 商品列表（不含已下架） | 否 |
| POST | `/api/products` | 发布商品 | 是 |
| GET | `/api/products/:id` | 详情，浏览量 +1 | 否 |
| GET | `/api/products/:id/messages` | 留言列表 | 否 |
| POST | `/api/products/:id/messages` | 发表留言 | 是 |
| GET | `/api/my/products` | 我的发布 | 是 |
| PATCH | `/api/products/:id/status` | 改状态 `on` / `sold` / `off` | 是（仅本人） |

## 数据模型

```sql
users     (id, username unique, nickname, password_hash, campus, contact, created_at)
sessions  (token pk, user_id → users, expires_at)
products  (id, owner_id → users, title, price numeric(10,2), description,
           category, images text[], status on|sold|off, views, created_at, updated_at)
messages  (id, product_id → products, from_user_id → users, content, created_at)
```

`category` 取值：`digital` 数码电子、`book` 教材书籍、`life` 生活用品、`sport` 运动户外、`fashion` 服饰美妆、`other` 其他。

## 自测

```bash
PORT=3200 node server.js &
BASE=http://localhost:3200 node test/api-test.mjs   # 20 项接口用例
```

覆盖注册、登录、会话、发布（含图片）、搜索、详情、留言、我的发布、售出/下架/重新上架、越权与未登录拦截。
