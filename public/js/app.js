'use strict';

/* ============================ 状态 & 小工具 ============================ */

const state = {
  me: null,
  categories: [],
  home: { q: '', category: '', sort: 'new', page: 1, items: [], total: 0, hasMore: false, loaded: false },
};

const view = document.getElementById('view');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const money = (n) => {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
};

function timeAgo(ts) {
  const diff = Date.now() - Number(ts || 0);
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 30 * 86400 * 1000) return `${Math.floor(diff / 86400000)} 天前`;
  const d = new Date(Number(ts));
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

function toast(message, type = '') {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = `toast show ${type}`;
  el.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    el.className = 'toast';
    setTimeout(() => { el.hidden = true; }, 250);
  }, 2200);
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = {};
  try { data = await res.json(); } catch { /* 忽略非 JSON 响应 */ }
  if (!res.ok) {
    const err = new Error(data.error || `请求失败（${res.status}）`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** 统一捕获异步操作错误 */
const run = (fn) => async (...args) => {
  try {
    await fn(...args);
  } catch (err) {
    if (err.status === 401) {
      saveReturnPath();
      toast('请先登录');
      location.hash = '#/login';
      return;
    }
    toast(err.message || '操作失败', 'error');
  }
};

const catOf = (id) => state.categories.find((c) => c.id === id) ||
  { id: 'other', name: '其他', icon: '✨' };

const STATUS_TEXT = { on: '在售', sold: '已售出', off: '已下架' };
const STATUS_CLASS = { on: '', sold: 'sold', off: 'off' };

function saveReturnPath() {
  const current = location.hash || '#/';
  if (!current.startsWith('#/login')) sessionStorage.setItem('afterLogin', current);
}

function renderLoginRequired(text) {
  saveReturnPath();
  view.innerHTML = `
    <div class="panel panel-narrow">
      <h1 class="panel-title">需要登录</h1>
      <p class="panel-sub">${esc(text)}</p>
      <a class="btn btn-primary btn-block" href="#/login">去登录 / 注册</a>
      <p class="form-tip" style="text-align:center;margin-top:14px">演示账号：demo &nbsp;/&nbsp; 密码：123456</p>
    </div>`;
}

/* ================================ 顶栏 ================================ */

function renderHeader() {
  const hash = location.hash || '#/';
  const links = [
    { href: '#/', text: '首页', match: (h) => h === '#/' || h === '' || h.startsWith('#/p/') },
    { href: '#/publish', text: '发布商品', match: (h) => h.startsWith('#/publish') },
    { href: '#/my', text: '我的发布', match: (h) => h.startsWith('#/my') },
  ];
  $('#nav').innerHTML = links
    .map((l) => `<a href="${l.href}" class="${l.match(hash) ? 'active' : ''}">${l.text}</a>`)
    .join('');

  const area = $('#userArea');
  if (state.me) {
    const initial = (state.me.nickname || state.me.username || '?').slice(0, 1);
    area.innerHTML = `
      <div class="user-chip">
        <div class="avatar">${esc(initial)}</div>
        <span class="name">${esc(state.me.nickname)}</span>
      </div>
      <button class="link-btn" id="logoutBtn" title="退出登录">退出</button>`;
    $('#logoutBtn').onclick = run(async () => {
      await api('/api/auth/logout', { method: 'POST' });
      state.me = null;
      toast('已退出登录');
      renderHeader();
      route();
    });
  } else {
    area.innerHTML = `<a class="btn btn-primary btn-sm" href="#/login">登录 / 注册</a>`;
  }
}

/* ================================ 首页 ================================ */

function productCard(p) {
  const img = (p.images || [])[0];
  const cat = catOf(p.category);
  const badge = p.status !== 'on'
    ? `<span class="badge ${p.status === 'sold' ? 'badge-sold' : 'badge-off'}">${STATUS_TEXT[p.status]}</span>`
    : '';
  return `
    <a class="card" href="#/p/${esc(p.id)}">
      <div class="thumb">
        <div class="thumb-empty">${cat.icon}</div>
        ${img ? `<img src="${esc(img)}" alt="${esc(p.title)}" loading="lazy" onerror="this.remove()">` : ''}
        ${badge}
      </div>
      <div class="card-body">
        <h3 class="card-title">${esc(p.title)}</h3>
        <div class="price"><small>¥</small>${money(p.price)}</div>
        <div class="card-meta">
          <span class="tag">${cat.icon} ${esc(cat.name)}</span>
          <span>${esc(p.seller?.nickname || '同学')} · ${timeAgo(p.createdAt)}</span>
        </div>
      </div>
    </a>`;
}

function renderHome() {
  const f = state.home;
  const total = f.total || 0;
  view.innerHTML = `
    <section class="hero">
      <p class="hero-kicker">同学之间 · 物尽其用</p>
      <h1>校园里的好东西<br>不一定要买新的</h1>
      <p class="hero-sub">教材、数码、单车、台灯……把闲置交给离你最近的室友、同班和隔壁宿舍。</p>
      <form class="search" id="searchForm">
        <input id="searchInput" placeholder="搜索教材 / 数码 / 自行车 / 台灯…" value="${esc(f.q)}" autocomplete="off">
        <button class="btn btn-primary" type="submit">搜索</button>
      </form>
      <div class="hero-stats">
        <span>在售 <b id="heroTotal">${total}</b> 件好物</span>
        <span>覆盖 <b>${state.categories.length || 6}</b> 个分类</span>
        <span>当面交易 · 无需线上支付</span>
      </div>
    </section>

    <div class="filters">
      <div class="chips" id="chips">
        <button class="chip ${!f.category ? 'active' : ''}" data-cat="">全部</button>
        ${state.categories.map((c) => `
          <button class="chip ${f.category === c.id ? 'active' : ''}" data-cat="${esc(c.id)}">
            ${c.icon} ${esc(c.name)}
          </button>`).join('')}
      </div>
      <div class="spacer"></div>
      <select class="select" id="sort">
        <option value="new" ${f.sort === 'new' ? 'selected' : ''}>最新发布</option>
        <option value="price-asc" ${f.sort === 'price-asc' ? 'selected' : ''}>价格从低到高</option>
        <option value="price-desc" ${f.sort === 'price-desc' ? 'selected' : ''}>价格从高到低</option>
        <option value="hot" ${f.sort === 'hot' ? 'selected' : ''}>最多浏览</option>
      </select>
    </div>

    <div class="section-head">
      <h2 id="listTitle">${f.q ? `“${esc(f.q)}” 的搜索结果` : '最新发布'}</h2>
      <span class="count" id="listCount"></span>
    </div>

    <div class="grid" id="grid">
      ${'<div class="skel"></div>'.repeat(8)}
    </div>
    <div id="moreWrap" style="text-align:center;margin-top:26px"></div>`;

  $('#searchForm').onsubmit = (e) => {
    e.preventDefault();
    f.q = $('#searchInput').value.trim();
    loadProducts(true);
    $('#listTitle').textContent = f.q ? `“${f.q}” 的搜索结果` : '最新发布';
  };

  $$('#chips .chip').forEach((chip) => {
    chip.onclick = () => {
      f.category = chip.dataset.cat;
      $$('#chips .chip').forEach((c) => c.classList.toggle('active', c === chip));
      loadProducts(true);
    };
  });

  $('#sort').onchange = (e) => {
    f.sort = e.target.value;
    loadProducts(true);
  };

  loadProducts(!f.loaded);
}

const loadProducts = run(async (reset) => {
  const f = state.home;
  if (reset) {
    f.page = 1;
    f.items = [];
    $('#grid').innerHTML = '<div class="skel"></div>'.repeat(4);
    $('#moreWrap').innerHTML = '';
  }
  const params = new URLSearchParams({
    q: f.q, category: f.category, sort: f.sort,
    page: String(f.page), pageSize: '12',
  });
  const data = await api(`/api/products?${params}`);
  f.items = reset ? data.items : f.items.concat(data.items);
  f.total = data.total;
  f.hasMore = data.hasMore;
  f.loaded = true;

  $('#listCount').textContent = `共 ${data.total} 件`;
  const heroTotal = $('#heroTotal');
  if (heroTotal) heroTotal.textContent = data.total;
  paintList();
});

function paintList() {
  const f = state.home;
  const grid = $('#grid');
  if (!f.items.length) {
    grid.className = '';
    grid.innerHTML = `
      <div class="empty">
        <span class="emoji">🧺</span>
        <h3>这里还空着</h3>
        <p>${f.q ? '没找到相关商品，换个关键词试试' : '成为第一个发布闲置的同学吧'}</p>
        <a class="btn btn-primary btn-sm" href="#/publish">去发布</a>
      </div>`;
    $('#moreWrap').innerHTML = '';
    return;
  }
  grid.className = 'grid';
  grid.innerHTML = f.items.map(productCard).join('');
  $('#moreWrap').innerHTML = f.hasMore
    ? `<button class="btn btn-ghost" id="moreBtn">加载更多</button>`
    : (f.items.length > 6 ? `<span class="form-tip">已经到底啦</span>` : '');
  const moreBtn = $('#moreBtn');
  if (moreBtn) {
    moreBtn.onclick = run(async () => {
      f.page += 1;
      moreBtn.disabled = true;
      moreBtn.textContent = '加载中…';
      await loadProducts(false);
    });
  }
}

/* ================================ 商品详情 ================================ */

async function renderDetail(id) {
  view.innerHTML = '<div class="panel">加载中…</div>';
  try {
    await loadDetail(id);
  } catch (err) {
    view.innerHTML = `
      <div class="panel panel-narrow">
        <h1 class="panel-title">打开失败</h1>
        <p class="panel-sub">${esc(err.message || '商品不存在')}</p>
        <a class="btn btn-primary btn-block" href="#/">返回首页</a>
      </div>`;
  }
}

async function loadDetail(id) {
  const { product } = await api(`/api/products/${id}`);
  const cat = catOf(product.category);
  const images = product.images || [];
  const initial = (product.seller?.nickname || '?').slice(0, 1);
  const contact = product.seller?.contact;

  view.innerHTML = `
    <a class="back" href="#/">← 返回列表</a>
    <div class="detail-main">
      <div class="gallery">
        <div class="gallery-main" id="galleryMain">
          ${images[0] ? `<img src="${esc(images[0])}" alt="${esc(product.title)}" id="galleryImg">` : cat.icon}
        </div>
        ${images.length > 1 ? `<div class="thumbs" id="thumbs">${images.map((src, i) => `
          <button data-src="${esc(src)}" class="${i === 0 ? 'active' : ''}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>` : ''}
      </div>

      <div class="detail-info">
        <div class="price-lg">
          <span><small style="font-size:17px">¥</small>${money(product.price)}</span>
          <span class="status-pill ${STATUS_CLASS[product.status]}">${STATUS_TEXT[product.status]}</span>
        </div>
        <h1 style="margin-top:12px">${esc(product.title)}</h1>
        <div class="meta-row">
          <span class="tag">${cat.icon} ${esc(cat.name)}</span>
          <span>${product.views} 次浏览</span>
          <span>发布于 ${timeAgo(product.createdAt)}</span>
          <span id="msgCountMeta">${product.messageCount} 条留言</span>
        </div>
        <div class="desc">${esc(product.description)}</div>

        <div class="seller-card">
          <div class="avatar">${esc(initial)}</div>
          <div>
            <div class="seller-name">${esc(product.seller?.nickname || '同学')}</div>
            <div class="seller-sub">${esc(product.seller?.campus || '未填写校区')}</div>
          </div>
          ${contact
            ? `<div class="contact">联系方式：${esc(contact)}</div>`
            : (state.me ? '' : '<div class="contact">登录后查看联系方式</div>')}
        </div>

        ${product.isOwner ? `
          <div class="owner-actions" id="ownerActions">
            ${product.status === 'on' ? `
              <button class="btn btn-primary" data-status="sold">标记为已售出</button>
              <button class="btn btn-ghost" data-status="off">下架商品</button>` : `
              <button class="btn btn-primary" data-status="on">重新上架</button>`}
            <a class="btn btn-ghost" href="#/my">管理我的发布</a>
          </div>` : ''}
      </div>
    </div>

    <section class="comments">
      <h2>留言咨询 <span class="count" id="msgCount">${product.messageCount} 条</span></h2>
      <div class="msg-list" id="msgList"></div>
      <div id="msgFormWrap"></div>
    </section>`;

  // 图片切换
  const thumbs = $('#thumbs');
  if (thumbs) {
    $$('button', thumbs).forEach((btn) => {
      btn.onclick = () => {
        $('#galleryImg').src = btn.dataset.src;
        $$('button', thumbs).forEach((b) => b.classList.toggle('active', b === btn));
      };
    });
  }

  // 卖家操作
  $$('#ownerActions [data-status]').forEach((btn) => {
    btn.onclick = run(async () => {
      btn.disabled = true;
      await api(`/api/products/${product.id}/status`, {
        method: 'PATCH',
        body: { status: btn.dataset.status },
      });
      toast({ sold: '已标记为售出', off: '商品已下架', on: '商品已重新上架' }[btn.dataset.status]);
      loadDetail(product.id);
    });
  });

  loadMessages(product);
}

const loadMessages = run(async (product) => {
  const { messages } = await api(`/api/products/${product.id}/messages`);
  const list = $('#msgList');
  if (!list) return;

  list.innerHTML = messages.length
    ? messages.map((m) => `
        <div class="msg ${m.isSeller ? 'is-seller' : ''}">
          <div class="avatar">${esc((m.author?.nickname || '?').slice(0, 1))}</div>
          <div style="flex:1;min-width:0">
            <div class="msg-head">
              <b>${esc(m.author?.nickname || '同学')}</b>
              ${m.isSeller ? '<span class="seller-tag">卖家</span>' : ''}
              <time>${timeAgo(m.createdAt)}</time>
            </div>
            <div class="msg-body">${esc(m.content)}</div>
          </div>
        </div>`).join('')
    : `<div class="empty" style="padding:26px 20px"><span class="emoji" style="font-size:28px">💬</span><p style="margin:0">还没有人留言，来问第一个问题吧</p></div>`;

  const wrap = $('#msgFormWrap');
  if (state.me) {
    wrap.innerHTML = `
      <form class="msg-form" id="msgForm">
        <textarea id="msgInput" maxlength="500" placeholder="想问什么？比如成色如何、能否小刀、什么时候方便取……"></textarea>
        <div class="row">
          <span class="form-tip">留言对所有人可见，请勿填写手机号等敏感信息</span>
          <button class="btn btn-primary btn-sm" type="submit">发送留言</button>
        </div>
      </form>`;
    $('#msgForm').onsubmit = run(async (e) => {
      e.preventDefault();
      const input = $('#msgInput');
      const content = input.value.trim();
      if (!content) return toast('留言内容不能为空');
      const btn = $('#msgForm button');
      btn.disabled = true;
      await api(`/api/products/${product.id}/messages`, { method: 'POST', body: { content } });
      input.value = '';
      btn.disabled = false;
      await loadMessages(product);
      const countEl = $('#msgCount');
      if (countEl) countEl.textContent = `${$$('#msgList .msg').length} 条`;
      const metaEl = $('#msgCountMeta');
      if (metaEl) metaEl.textContent = `${$$('#msgList .msg').length} 条留言`;
      toast('留言已发布');
      $('#msgList').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  } else {
    wrap.innerHTML = `
      <div class="login-hint">
        <a href="#/login" id="msgLogin">登录</a> 后可以向卖家留言咨询
      </div>`;
    const link = $('#msgLogin');
    if (link) link.onclick = saveReturnPath;
  }
});

/* ================================ 发布商品 ================================ */

function renderPublish() {
  if (!state.me) return renderLoginRequired('发布闲置需要先登录，登录后即可上传图片、填写价格。');

  let draftImages = [];

  view.innerHTML = `
    <div class="panel">
      <h1 class="panel-title">发布闲置</h1>
      <p class="panel-sub">照片真实、描述清楚，更容易遇到爽快的同学。</p>

      <form id="publishForm" novalidate>
        <div class="field">
          <label>商品图片 <span class="hint">最多 6 张，第一张为封面</span></label>
          <div class="uploader" id="uploader">
            <button type="button" class="upload-add" id="addImage"><span>＋</span>添加图片</button>
          </div>
          <input type="file" id="fileInput" accept="image/*" multiple hidden>
        </div>

        <div class="field">
          <label for="title">标题 <span class="required">*</span></label>
          <input class="input" id="title" maxlength="40" placeholder="例如：iPad 9 代 64G 全网通，送保护壳">
        </div>

        <div class="grid-2">
          <div class="field">
            <label for="price">价格（元） <span class="required">*</span></label>
            <input class="input" id="price" type="number" min="0" step="0.01" placeholder="0 表示免费送">
          </div>
          <div class="field">
            <label for="category">分类 <span class="required">*</span></label>
            <select class="select-full" id="category">
              <option value="">请选择分类</option>
              ${state.categories.map((c) => `<option value="${esc(c.id)}">${c.icon} ${esc(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label for="description">描述 <span class="required">*</span></label>
          <textarea class="textarea" id="description" maxlength="2000"
            placeholder="成色、购买时间、有无配件、为什么出、交易地点……写得越清楚，问的人越多"></textarea>
        </div>

        <div class="form-foot">
          <button class="btn btn-primary" type="submit" id="submitBtn">立即发布</button>
          <span class="form-tip">本站不提供线上支付，请当面确认商品后再交易。</span>
        </div>
      </form>
    </div>`;

  const uploader = $('#uploader');
  const addBtn = $('#addImage');
  const fileInput = $('#fileInput');

  function paintImages() {
    $$('.upload-item', uploader).forEach((el) => el.remove());
    draftImages.forEach((src, index) => {
      const item = document.createElement('div');
      item.className = 'upload-item';
      item.innerHTML = `<img src="${src}" alt=""><button type="button" class="remove" data-index="${index}">×</button>`;
      uploader.insertBefore(item, addBtn);
    });
    addBtn.style.display = draftImages.length >= 6 ? 'none' : 'grid';
    $$('.upload-item .remove', uploader).forEach((btn) => {
      btn.onclick = () => {
        draftImages.splice(Number(btn.dataset.index), 1);
        paintImages();
      };
    });
  }

  addBtn.onclick = () => fileInput.click();

  fileInput.onchange = run(async () => {
    const files = Array.from(fileInput.files || []).slice(0, 6 - draftImages.length);
    // 线上单次提交有 4.5MB 限制，base64 还会膨胀约 1/3，这里按 3.4MB 控总量
    const MAX_TOTAL = 3.4 * 1024 * 1024;
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      if (file.size > 8 * 1024 * 1024) {
        toast('单张图片请小于 8MB', 'error');
        continue;
      }
      let dataUrl = await compressImage(file);
      if (dataUrl.length > 700 * 1024) dataUrl = await compressImage(file, 1024, 0.7);
      const used = draftImages.reduce((sum, src) => sum + src.length, 0);
      if (used + dataUrl.length > MAX_TOTAL) {
        toast('图片总大小超出上限，删掉一两张再试', 'error');
        break;
      }
      draftImages.push(dataUrl);
    }
    fileInput.value = '';
    paintImages();
  });

  $('#publishForm').onsubmit = run(async (e) => {
    e.preventDefault();
    const title = $('#title').value.trim();
    const price = $('#price').value.trim();
    const category = $('#category').value;
    const description = $('#description').value.trim();

    if (title.length < 2) return toast('标题至少 2 个字');
    if (price === '' || Number(price) < 0) return toast('请填写正确的价格');
    if (!category) return toast('请选择分类');
    if (description.length < 5) return toast('描述至少 5 个字，方便同学了解');

    const btn = $('#submitBtn');
    btn.disabled = true;
    btn.textContent = '发布中…';
    try {
      const { product } = await api('/api/products', {
        method: 'POST',
        body: { title, price: Number(price), category, description, images: draftImages },
      });
      toast('发布成功');
      state.home.loaded = false;
      state.home.page = 1;
      location.hash = `#/p/${product.id}`;
    } finally {
      btn.disabled = false;
      btn.textContent = '立即发布';
    }
  });
}

/** 前端压缩图片，避免上传过大 */
function compressImage(file, max = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (Math.max(width, height) > max) {
        const ratio = max / Math.max(width, height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片读取失败'));
    };
    img.src = url;
  });
}

/* ================================ 我的发布 ================================ */

function renderMy() {
  if (!state.me) return renderLoginRequired('登录后可以查看自己发布的商品，并进行售出、下架等管理。');

  view.innerHTML = `
    <div class="section-head" style="margin-bottom:18px">
      <h2>我的发布</h2>
      <span class="count" id="myCount"></span>
      <div class="spacer"></div>
      <a class="btn btn-primary btn-sm" href="#/publish">＋ 发布新商品</a>
    </div>
    <div class="tabs" id="myTabs">
      <button class="tab active" data-tab="all">全部</button>
      <button class="tab" data-tab="on">在售</button>
      <button class="tab" data-tab="sold">已售出</button>
      <button class="tab" data-tab="off">已下架</button>
    </div>
    <div class="row-list" id="myList"><div class="skel" style="height:120px"></div></div>`;

  renderMy._tab = 'all';
  $$('#myTabs .tab').forEach((tab) => {
    tab.onclick = () => {
      renderMy._tab = tab.dataset.tab;
      $$('#myTabs .tab').forEach((t) => t.classList.toggle('active', t === tab));
      paintMy();
    };
  });

  loadMy();
}

let myItems = [];

const loadMy = run(async () => {
  const { items } = await api('/api/my/products');
  myItems = items;
  paintMy();
});

function paintMy() {
  const tab = renderMy._tab || 'all';
  const list = myItems.filter((p) => tab === 'all' || p.status === tab);
  const countEl = $('#myCount');
  if (countEl) countEl.textContent = `共 ${myItems.length} 件 · 在售 ${myItems.filter((p) => p.status === 'on').length} 件`;

  const box = $('#myList');
  if (!box) return;

  if (!list.length) {
    box.className = 'row-list';
    box.innerHTML = `
      <div class="empty">
        <span class="emoji">📦</span>
        <h3>暂无${tab === 'all' ? '' : STATUS_TEXT[tab]}商品</h3>
        <p>发布闲置，让它去到更需要的同学手里</p>
        <a class="btn btn-primary btn-sm" href="#/publish">去发布</a>
      </div>`;
    return;
  }

  box.className = 'row-list';
  box.innerHTML = list.map((p) => {
    const cat = catOf(p.category);
    const img = (p.images || [])[0];
    return `
      <div class="row-item">
        <a class="row-thumb" href="#/p/${esc(p.id)}">
          ${img ? `<img src="${esc(img)}" alt="" onerror="this.remove()">` : cat.icon}
        </a>
        <div class="row-main">
          <h3><a href="#/p/${esc(p.id)}">${esc(p.title)}</a></h3>
          <div class="sub">
            <span class="price" style="font-size:16px">¥${money(p.price)}</span>
            <span class="status-pill ${STATUS_CLASS[p.status]}">${STATUS_TEXT[p.status]}</span>
            <span>${cat.name}</span>
            <span>${p.views} 浏览</span>
            <span>${p.messageCount} 留言</span>
            <span>${timeAgo(p.createdAt)}</span>
          </div>
        </div>
        <div class="row-side">
          <div class="row-actions">
            ${p.status === 'on' ? `
              <button class="btn btn-sm btn-primary" data-id="${esc(p.id)}" data-status="sold">标记售出</button>
              <button class="btn btn-sm btn-ghost" data-id="${esc(p.id)}" data-status="off">下架</button>` : `
              <button class="btn btn-sm btn-ghost" data-id="${esc(p.id)}" data-status="on">重新上架</button>`}
            <a class="btn btn-sm btn-ghost" href="#/p/${esc(p.id)}">查看</a>
          </div>
        </div>
      </div>`;
  }).join('');

  $$('#myList [data-status]').forEach((btn) => {
    btn.onclick = run(async () => {
      btn.disabled = true;
      await api(`/api/products/${btn.dataset.id}/status`, {
        method: 'PATCH',
        body: { status: btn.dataset.status },
      });
      toast({ sold: '已标记为售出', off: '已下架', on: '已重新上架' }[btn.dataset.status]);
      await loadMy();
    });
  });
}

/* ================================ 登录注册 ================================ */

function renderAuth(mode = 'login') {
  if (state.me) {
    view.innerHTML = `
      <div class="panel panel-narrow">
        <h1 class="panel-title">你已登录</h1>
        <p class="panel-sub">当前账号：${esc(state.me.nickname)}（${esc(state.me.username)}）</p>
        <a class="btn btn-primary btn-block" href="#/my">进入我的发布</a>
        <button class="btn btn-ghost btn-block" id="switchAccount" style="margin-top:10px">退出并切换账号</button>
      </div>`;
    $('#switchAccount').onclick = run(async () => {
      await api('/api/auth/logout', { method: 'POST' });
      state.me = null;
      renderHeader();
      renderAuth('login');
    });
    return;
  }

  view.innerHTML = `
    <div class="panel panel-narrow">
      <div class="tabs" id="authTabs" style="margin-bottom:20px">
        <button class="tab ${mode === 'login' ? 'active' : ''}" data-mode="login">登录</button>
        <button class="tab ${mode === 'register' ? 'active' : ''}" data-mode="register">注册</button>
      </div>
      <h1 class="panel-title" id="authTitle">${mode === 'login' ? '欢迎回来' : '加入校园集市'}</h1>
      <p class="panel-sub" id="authSub">${mode === 'login' ? '登录后即可发布闲置、留言咨询。' : '注册一个账号，把宿舍里的闲置挂出来。'}</p>

      <form id="authForm" novalidate>
        <div class="field">
          <label for="username">账号</label>
          <input class="input" id="username" autocomplete="username" placeholder="3-20 位字母、数字或下划线">
        </div>
        <div class="field">
          <label for="password">密码</label>
          <input class="input" id="password" type="password" autocomplete="current-password" placeholder="至少 6 位">
        </div>
        <div id="registerFields" ${mode === 'login' ? 'hidden' : ''}>
          <div class="field">
            <label for="password2">确认密码</label>
            <input class="input" id="password2" type="password" autocomplete="new-password" placeholder="再输入一次密码">
          </div>
          <div class="field">
            <label for="nickname">昵称</label>
            <input class="input" id="nickname" maxlength="20" placeholder="同学们看到的名字，例如：林小满">
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="campus">校区 / 宿舍区</label>
              <input class="input" id="campus" maxlength="30" placeholder="例如：中牟校区 3 号宿舍楼">
            </div>
            <div class="field">
              <label for="contact">联系方式</label>
              <input class="input" id="contact" maxlength="50" placeholder="微信 / QQ，仅登录用户可见">
            </div>
          </div>
        </div>
        <button class="btn btn-primary btn-block" type="submit" id="authSubmit">
          ${mode === 'login' ? '登录' : '注册并登录'}
        </button>
      </form>
      <p class="form-tip" style="text-align:center;margin-top:16px">
        演示账号 demo &nbsp;/&nbsp; 密码 123456
      </p>
    </div>`;

  let currentMode = mode;

  $$('#authTabs .tab').forEach((tab) => {
    tab.onclick = () => {
      const next = tab.dataset.mode;
      if (next === currentMode) return;
      renderAuth(next);
    };
  });

  $('#authForm').onsubmit = run(async (e) => {
    e.preventDefault();
    const username = $('#username').value.trim();
    const password = $('#password').value;
    const btn = $('#authSubmit');

    if (!username) return toast('请输入账号');
    if (password.length < 6) return toast('密码至少 6 位');

    const payload = { username, password };
    if (currentMode === 'register') {
      const password2 = $('#password2').value;
      if (password !== password2) return toast('两次输入的密码不一致');
      payload.nickname = $('#nickname').value.trim();
      payload.campus = $('#campus').value.trim();
      payload.contact = $('#contact').value.trim();
    }

    btn.disabled = true;
    btn.textContent = currentMode === 'login' ? '登录中…' : '注册中…';
    try {
      const path = currentMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const { user } = await api(path, { method: 'POST', body: payload });
      state.me = user;
      renderHeader();
      toast(currentMode === 'login' ? '登录成功' : '注册成功，欢迎加入');
      const back = sessionStorage.getItem('afterLogin');
      sessionStorage.removeItem('afterLogin');
      location.hash = back && back !== '#/login' ? back : '#/';
    } finally {
      btn.disabled = false;
      btn.textContent = currentMode === 'login' ? '登录' : '注册并登录';
    }
  });
}

/* ================================ 路由 ================================ */

function route() {
  const hash = location.hash || '#/';
  const detail = hash.match(/^#\/p\/([\w-]+)/);

  if (detail) {
    renderDetail(detail[1]);
  } else if (hash.startsWith('#/publish')) {
    renderPublish();
  } else if (hash.startsWith('#/my')) {
    renderMy();
  } else if (hash.startsWith('#/login')) {
    renderAuth('login');
  } else {
    renderHome();
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ================================ 启动 ================================ */

(async function boot() {
  try {
    const [catData, meData] = await Promise.all([
      api('/api/categories'),
      api('/api/auth/me').catch(() => ({ user: null })),
    ]);
    state.categories = catData.categories || [];
    state.me = meData.user || null;
  } catch (err) {
    toast('初始化失败，请确认服务已启动', 'error');
  }
  renderHeader();
  route();
  window.addEventListener('hashchange', () => {
    renderHeader();
    route();
  });
})();
