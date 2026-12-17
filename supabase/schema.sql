-- =====================================================================
-- 校园集市 · Supabase 初始化脚本
-- 在 Supabase 控制台 → SQL Editor 里整段执行一次即可。
-- 说明：业务数据全部只由服务端（service_role key）读写，
--      因此开启 RLS 但不建策略，anon / authenticated 一律无法访问。
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. 表结构
-- ---------------------------------------------------------------------
create table if not exists public.users (
  id            uuid primary key default gen_random_uuid(),
  username      text not null unique,
  nickname      text not null,
  password_hash text not null,
  campus        text not null default '',
  contact       text not null default '',
  created_at    timestamptz not null default now()
);

create table if not exists public.sessions (
  token      text primary key,
  user_id    uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_expires_idx on public.sessions (expires_at);

create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.users(id) on delete cascade,
  title       text not null,
  price       numeric(10, 2) not null check (price >= 0),
  description text not null default '',
  category    text not null,
  images      text[] not null default '{}',
  status      text not null default 'on' check (status in ('on', 'sold', 'off')),
  views       integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists products_status_created_idx on public.products (status, created_at desc);
create index if not exists products_category_idx on public.products (category);
create index if not exists products_owner_idx on public.products (owner_id, created_at desc);

create table if not exists public.messages (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  from_user_id uuid not null references public.users(id) on delete cascade,
  content      text not null,
  created_at   timestamptz not null default now()
);
create index if not exists messages_product_idx on public.messages (product_id, created_at);

-- ---------------------------------------------------------------------
-- 2. 视图：商品带卖家信息和留言数，一次查询取全列表所需字段
-- ---------------------------------------------------------------------
create or replace view public.products_view as
select
  p.id, p.owner_id, p.title, p.price, p.description, p.category, p.images,
  p.status, p.views, p.created_at, p.updated_at,
  u.nickname as seller_nickname,
  u.campus   as seller_campus,
  u.contact  as seller_contact,
  coalesce((select count(*) from public.messages m where m.product_id = p.id), 0)::int as message_count
from public.products p
join public.users u on u.id = p.owner_id;

create or replace view public.messages_view as
select m.id, m.product_id, m.from_user_id, m.content, m.created_at,
       u.nickname as author_nickname
from public.messages m
join public.users u on u.id = m.from_user_id;

-- ---------------------------------------------------------------------
-- 3. 浏览量自增（避免读改写的并发问题）
-- ---------------------------------------------------------------------
create or replace function public.increment_product_views(pid uuid)
returns void
language sql
as $$
  update public.products set views = views + 1 where id = pid;
$$;

-- ---------------------------------------------------------------------
-- 4. 权限收紧：只允许服务端 service_role 访问
-- ---------------------------------------------------------------------
alter table public.users    enable row level security;
alter table public.sessions enable row level security;
alter table public.products enable row level security;
alter table public.messages enable row level security;
-- 故意不创建任何策略：anon / authenticated 无法读写，service_role 绕过 RLS

revoke all on public.users, public.sessions, public.products, public.messages from anon, authenticated;
revoke all on public.products_view, public.messages_view from anon, authenticated;
revoke all on function public.increment_product_views(uuid) from anon, authenticated;

-- 新建的视图不会自动继承 service_role 权限，必须显式授权（否则报 permission denied for view）
grant all on public.users, public.sessions, public.products, public.messages to service_role;
grant all on public.products_view, public.messages_view to service_role;
grant execute on function public.increment_product_views(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 5. Storage：商品图片桶（公开读，写入只走服务端）
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

drop policy if exists "product images public read" on storage.objects;
create policy "product images public read"
  on storage.objects for select
  using (bucket_id = 'product-images');

-- =====================================================================
-- 执行完成后：
--   1) 到 Project Settings → API 复制 Project URL 和 service_role key
--   2) 填进项目根目录的 .env（参考 .env.example）
--   3) node server.js，或用 npm run seed 写入演示数据
-- =====================================================================
