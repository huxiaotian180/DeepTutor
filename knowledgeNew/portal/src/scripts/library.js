// library.js — 资料库页：运行时读取人工维护的 /library-data/library.json，
// 分组默认全部收起、点击分组标题展开；点击后在当前标签页内打开

const DATA_URL = '/library-data/library.json';
const DATA_DIR = '/library-data/';

const titleEl = document.getElementById('mat-title');
const countEl = document.getElementById('mat-count');
const contentEl = document.getElementById('mat-content');
const toggleEl = document.getElementById('mat-toggle');

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 地址三种写法都放行，点击后在当前标签页内打开（不新开标签页）：
//   1. http(s) 外部链接
//   2. 以单个 / 开头的站内路径
//   3. 不带路径的本地 HTML 文件名（如 页面.html），按放在 library-data 目录处理
// 其余（含 javascript:、//host、.. 路径、空值）按「暂未上线」处理
function safeUrl(url) {
  const u = String(url ?? '').trim();
  if (/^https?:\/\//i.test(u)) return u;
  if (/^\/(?!\/)/.test(u)) return u;
  if (/^[^/\\]+\.html?$/i.test(u)) return DATA_DIR + encodeURIComponent(u);
  return '';
}

function renderLink(link) {
  const title = escapeHtml(String(link.title || '链接').trim() || '链接');
  const href = safeUrl(link.url);
  if (!href) {
    return `<li><div class="mat-file is-disabled"><span class="mat-file-label">${title}</span><span class="mat-state">暂未上线</span></div></li>`;
  }
  return `<li><a class="mat-file" href="${escapeHtml(href)}"><span class="mat-file-label">${title}</span><span class="mat-file-open" aria-hidden="true">打开 ›</span></a></li>`;
}

function groupName(group) {
  return String(group?.title || '资料').trim() || '资料';
}

function renderGroup(group, collapsed) {
  const name = groupName(group);
  const label = escapeHtml(name);
  const links = Array.isArray(group.links) ? group.links : [];
  const items = links.length
    ? links.map((link) => renderLink(link)).join('')
    : '<li><div class="mat-file is-disabled"><span class="mat-file-label">暂未上线</span></div></li>';
  const openable = links.filter((link) => safeUrl(link.url)).length;
  const pill = openable ? `<span class="count">${openable}</span>` : '';
  return `<section class="lib-group${collapsed.has(name) ? ' is-collapsed' : ''}" data-group="${escapeHtml(name)}">
      <button class="lib-group-header" type="button" aria-expanded="${!collapsed.has(name)}">
        <h2 class="book-title">${label}</h2>${pill}<span class="mat-chevron" aria-hidden="true"></span>
      </button>
      <ul class="mat-list">${items}</ul>
    </section>`;
}

// ---- 分组折叠状态：默认全部收起，不保存状态，每次进入页面都是收起的 ----

// 只存在内存里，回到资料列表时清空
const collapsed = new Set();

function syncGroups() {
  const set = collapsed;
  contentEl.querySelectorAll('.lib-group').forEach((sec) => {
    const name = sec.dataset.group || '';
    const off = set.has(name);
    sec.classList.toggle('is-collapsed', off);
    sec.querySelector('.lib-group-header').setAttribute('aria-expanded', String(!off));
  });
  const anyOpen = [...contentEl.querySelectorAll('.lib-group')].some((sec) => !sec.classList.contains('is-collapsed'));
  toggleEl.hidden = !contentEl.querySelector('.lib-group');
  toggleEl.textContent = anyOpen ? '全部折叠' : '全部展开';
  toggleEl.setAttribute('aria-label', anyOpen ? '全部折叠' : '全部展开');
}

function render(data) {
  cache = data;
  const viewPath = viewPathFromHash();
  if (viewPath && isListed(viewPath)) {
    viewTitle = '';
    // 记下这条资料在清单里的名称，标题栏用它代替文件名（地址比较前先还原编码，文件名可能含中文）
    for (const g of data?.groups || []) {
      for (const link of (Array.isArray(g?.links) ? g.links : [])) {
        const href = safeUrl(link?.url);
        let same = href === viewPath;
        try { same = same || decodeURIComponent(href) === viewPath; } catch { /* 忽略无法解码的地址 */ }
        if (same) viewTitle = String(link.title || '');
      }
    }
    renderView(viewPath);
    return;
  }
  document.querySelector('.lib-hero').style.display = '';
  const groups = Array.isArray(data?.groups) ? data.groups : [];
  if (typeof data?.title === 'string' && data.title.trim()) titleEl.textContent = data.title.trim();

  // 只把地址有效的条目算作「链接」，地址为空的单独计数，避免高估可打开的数量
  let openable = 0;
  let pending = 0;
  for (const g of groups) {
    for (const link of (Array.isArray(g?.links) ? g.links : [])) {
      if (safeUrl(link?.url)) openable++;
      else pending++;
    }
  }
  countEl.innerHTML = pending
    ? `${groups.length} 个分组 · ${openable} 个链接 · ${pending} 条暂未上线`
    : `${groups.length} 个分组 · ${openable} 个链接`;

  if (!groups.length) {
    contentEl.innerHTML = '<div class="mat-empty"><div class="big">资料库还是空的</div><div class="tip">在 /library-data/library.json 里添加分组和链接后，刷新页面即可看到</div></div>';
    return;
  }

  collapsed.clear();
  groups.forEach((group) => collapsed.add(groupName(group)));
  contentEl.innerHTML = groups.map((group) => renderGroup(group, collapsed)).join('');
  syncGroups();
}

// 点击后的打开方式：
// - 内嵌（本地 HTML 默认，或清单里标了 "embed": true 的链接）：地址写进 #view=…，在顶栏下方显示，顶栏保持常驻。
// - 直接打开（其余链接）：在当前标签页跳转，不经过内嵌。
contentEl.addEventListener('click', (e) => {
  const a = e.target.closest('a.mat-file');
  if (!a) return;
  const href = a.getAttribute('href') || '';
  if (!isListed(href)) return;
  e.preventDefault();
  viewTitle = a.querySelector('.mat-file-label')?.textContent || '';
  location.hash = `view=${href}`;
});

contentEl.addEventListener('click', (e) => {
  if (e.target.closest('[data-fullscreen]')) {
    const view = contentEl.querySelector('.mat-view');
    // 浏览器不支持时会直接隐藏按钮，这里只是兜底
    if (document.fullscreenElement) document.exitFullscreen();
    else view?.requestFullscreen?.().catch(() => {});
    return;
  }
  if (e.target.closest('[data-back]')) {
    if (history.length > 1) { exitView = true; history.back(); }
    else location.hash = '';
  }
});

// ---- 内嵌查看模式（#view=…）----

let cache = null;
let viewTitle = '';
let renderedViewPath = ''; // 查看器当前显示的地址，用来判断 hashchange 是否需要重建

function viewPathFromHash() {
  const m = /^#view=(.+)$/.exec(location.hash);
  if (!m) return '';
  let p = '';
  try { p = decodeURIComponent(m[1]); } catch { return ''; }
  if (p.startsWith(DATA_DIR)) {
    // 本地 HTML：限定 library-data 目录，拒绝 .. 路径
    return p.includes('..') || !/\.html?$/i.test(p) ? '' : p;
  }
  // 站内路径与外部链接：必须是清单里标了 "embed": true 的链接才内嵌（见 isListed），防止嵌入任意网站
  if (/^https?:\/\//i.test(p) || /^\/(?!\/)/.test(p)) return p;
  return '';
}

// 该地址是否允许内嵌：library-data 下的本地 HTML 默认内嵌；其他链接需要在清单里标记 "embed": true
function isListed(path) {
  if (path.startsWith(DATA_DIR)) return true;
  return (cache?.groups || []).some((g) => (Array.isArray(g?.links) ? g.links : []).some((link) => {
    if (link?.embed !== true) return false;
    const href = safeUrl(link?.url);
    if (href === path) return true;
    try { return decodeURIComponent(href) === path; } catch { return false; }
  }));
}

// 内嵌区域的高度：清单里标了 "ratio": "16:9" 的资料按比例定高（如幻灯片），避免上下留白；
// 可选 "offset": 数字，给资料自带的工具栏等额外加高。未标注的资料占满顶栏以下的剩余高度。
let viewFit = null;

function parseFit(link) {
  const m = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(String(link?.ratio ?? '').trim());
  if (!m) return null;
  // 「16:9」表示宽:高，这里换算成 高/宽
  const ratio = Number(m[2]) / Number(m[1]);
  if (!(ratio > 0)) return null;
  const offset = Number(link.offset);
  return { ratio, offset: Number.isFinite(offset) ? Math.max(0, offset) : 0 };
}

// 在清单里查找地址对应的条目
function findLink(path) {
  for (const g of cache?.groups || []) {
    for (const link of (Array.isArray(g?.links) ? g.links : [])) {
      const href = safeUrl(link?.url);
      if (href === path) return link;
      try { if (decodeURIComponent(href) === path) return link; } catch { /* 忽略无法解码的地址 */ }
    }
  }
  return null;
}

function fitView() {
  const view = document.querySelector('.mat-view');
  const nav = document.querySelector('.topnav');
  if (!view || !nav) return;
  // 上限：顶栏以下的全部剩余高度
  const max = Math.max(200, window.innerHeight - nav.getBoundingClientRect().height);
  const barHeight = view.querySelector('.mat-view-bar')?.offsetHeight || 0;
  // 按比例时：内嵌页面本身的高度 + 返回栏高度（内嵌页面左右各有 1px 边框，宽度要减去）
  const frameHeight = viewFit
    ? Math.max(240, (view.getBoundingClientRect().width - 2) * viewFit.ratio + viewFit.offset)
    : max - barHeight;
  view.style.height = `${Math.min(max, barHeight + frameHeight)}px`;
}

function renderView(path) {
  renderedViewPath = path;
  document.querySelector('.lib-hero').style.display = 'none';
  contentEl.innerHTML = `<div class="mat-view">
      <div class="mat-view-bar">
        <button class="lib-sub-toggle" type="button" data-back>‹ 返回资料库</button>
        <span class="mat-view-title">${escapeHtml(viewTitle || decodeURIComponent(path.split('/').pop()) || '资料')}</span>
        <button class="lib-sub-toggle" type="button" data-fullscreen${document.fullscreenEnabled ? '' : ' hidden'}>全屏</button>
      </div>
      <iframe src="${escapeHtml(path)}" title="${escapeHtml(viewTitle || '资料')}" allow="fullscreen"></iframe>
    </div>`;
  viewFit = parseFit(findLink(path));
  fitView();
  applyBackground(path);
  consumeSwipe(frame, path);
}

// 桌面浏览器里，触控板横向滑动如果页面没有「处理掉」，会被浏览器当成前进/后退手势：
// 左滑没有可前进的记录，手势落回幻灯片，所以是内嵌的幻灯片在翻页；
// 右滑则被浏览器当成后退，整个页面跟着滑动并退出查看器。
// 这里从两方面让右滑和左滑一致：给内嵌页面补上「横向滚动到边界不交给浏览器」的样式，
// 同时把纯横向的滚轮事件标记为已处理。浏览器不再发起后退，滑动交给幻灯片自己翻页。
// 只对本地幻灯片（带「上一页」按钮的页面）生效，可横向滚动的文档不受影响。
function consumeSwipe(frame, path) {
  if (!path.startsWith(DATA_DIR)) return;
  frame.addEventListener('load', () => {
    try {
      const doc = frame.contentDocument;
      if (!doc.getElementById('prev')) return;
      const style = doc.createElement('style');
      style.textContent = 'html,body{overscroll-behavior-x:contain!important}';
      doc.head.appendChild(style);
      doc.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) e.preventDefault();
      }, { passive: false, capture: true });
    } catch { /* 跨域资料无法注入 */ }
  });
}

// 给内嵌的本地 HTML 换外围背景色（不修改源文件）：清单里标了 "background": "#ffffff" 时，
// 页面加载后往里面补一段样式。除背景外，还把常见幻灯片模板的操作栏改成深色字，避免浅色字压在浅底上看不清。
// 只对 library-data 下的本地 HTML 生效（同源才能补样式），外部链接不受影响。
function applyBackground(path) {
  const color = String(findLink(path)?.background ?? '').trim();
  // 只接受普通颜色写法，防止把任意样式写进内嵌页面
  if (!path.startsWith(DATA_DIR) || !/^[#a-z0-9(),.%\s-]+$/i.test(color)) return;
  const frame = contentEl.querySelector('.mat-view iframe');
  frame?.addEventListener('load', () => {
    try {
      const style = frame.contentDocument.createElement('style');
      style.textContent = [
        `html,body{background:${color}!important}`,
        '.tip{color:#6b7472!important}',
        '.controls{color:#3a4448!important}',
        '.controls button{background:#ffffff!important;border-color:#cfd6d7!important;color:#2c353a!important}',
        '.controls button:hover{background:#f3ede3!important}',
        '.progress{background:#e3e7e8!important}',
      ].join('');
      frame.contentDocument.head.appendChild(style);
    } catch { /* 页面不允许访问时保持原样 */ }
  });
}

function showList() {
  if (cache) render(cache);
}

window.addEventListener('hashchange', () => {
  exitView = false;
  // 后退被拦下、正在前进回查看器：这一次 hashchange 的地址是空的，不能当成关闭，否则查看器会被拆掉重建
  if (restoringView) return;
  const path = viewPathFromHash();
  if (path && cache && isListed(path)) {
    // 查看器已经开着就不重建：后退被拦下后前进回查看器记录时也会走到这里，重建会让幻灯片重载回第 1 页
    if (path !== renderedViewPath) renderView(path);
  } else {
    renderedViewPath = '';
    showList();
  }
});

// ---- 浏览器的「后退」手势（触控板右滑、微信右滑）在幻灯片里应当是「上一页」而不是退出查看器 ----
// 幻灯片翻页只替换自己地址里的页码，不产生浏览记录，所以查看器打开后整个标签页只多了一条记录；
// 直接后退就会退出查看器。这里在后退发生时读一下幻灯片的页码：不在第 1 页就立刻前进回查看器
// 那条记录并让幻灯片退一页，历史栈不变；到第 1 页再后退才真正关闭。
let exitView = false;      // 用户点了「返回资料库」，这次后退不拦截
let restoringView = false; // 正在前进回查看器，期间的 hashchange 不要重新渲染

function deckOnLaterSlide() {
  try {
    const frame = contentEl.querySelector('.mat-view iframe');
    const page = Number(frame.contentWindow.location.hash.slice(1));
    const prev = frame.contentDocument.getElementById('prev');
    return prev && Number.isInteger(page) && page > 1 ? prev : null;
  } catch { return null; } // 外部资料读不到页码，按普通后退处理
}

window.addEventListener('popstate', () => {
  // 后退时地址已经没有 #view=，所以这里直接看能否退一页
  if (exitView || viewPathFromHash()) return;
  const prev = deckOnLaterSlide();
  if (!prev) return;
  restoringView = true;
  prev.click();
  history.forward();
  // 拦截窗口到这时结束：前进已经发生就什么都不用做；极少数情况下前进没有发生，按普通后退收尾，回到资料列表
  setTimeout(() => {
    if (!restoringView) return;
    restoringView = false;
    if (!viewPathFromHash()) showList();
  }, 400);
});
window.addEventListener('resize', fitView);
document.addEventListener('fullscreenchange', () => {
  const btn = contentEl.querySelector('[data-fullscreen]');
  if (btn) btn.textContent = document.fullscreenElement ? '退出全屏' : '全屏';
});

async function load() {
  contentEl.innerHTML = '<div class="loading">正在加载资料…</div>';
  try {
    const res = await fetch(DATA_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    render(await res.json());
  } catch {
    contentEl.innerHTML = `<div class="mat-empty"><div class="big">资料暂时打不开</div><div class="tip">请检查网络后重试</div><button class="lib-sub-toggle" type="button" data-retry>重试</button></div>`;
  }
}

contentEl.addEventListener('click', (e) => {
  if (e.target.closest('[data-retry]')) load();
});

// 点击分组标题折叠 / 展开该分组
contentEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.lib-group-header');
  if (!btn) return;
  const set = collapsed;
  const name = btn.closest('.lib-group').dataset.group || '';
  if (set.has(name)) set.delete(name);
  else set.add(name);
  syncGroups();
});

toggleEl.addEventListener('click', () => {
  const names = [...contentEl.querySelectorAll('.lib-group')].map((sec) => sec.dataset.group || '');
  // 有展开的分组就全部收起，否则全部展开
  const anyOpen = names.some((n) => !collapsed.has(n));
  collapsed.clear();
  if (anyOpen) names.forEach((n) => collapsed.add(n));
  syncGroups();
});

// 从外部链接返回时，浏览器可能直接恢复离开前的页面：重新收起全部分组
window.addEventListener('pageshow', (e) => {
  if (e.persisted && cache) render(cache); // render 会清空 collapsed 并重新收起
});

load();
