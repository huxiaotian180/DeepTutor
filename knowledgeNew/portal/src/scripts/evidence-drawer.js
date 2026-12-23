// 原文证据抽屉（add-evidence-drilldown D3/D5/D8）
// 契约：openEvidence({ slug, pages, title, claimText, focusPage, deeplink, onClose })
//   pages   —— 命中的页码数组（来自 anchors），用于页码标签条
//   focusPage —— 初始定位页；不在 pages 内时回落到 pages[0]
//   claimText —— 传入则取其前 24 字做精确子串高亮（只折叠空白，不做模糊匹配）
//                调用方应传原文引文（claim.evidence[].quote），而不是改写后的答案
// 原文按书懒加载，模块级 Map 缓存；同一会话内不重复请求。

const EV_URL = (slug) => `/data/evidence/${slug}.json`;
const HL_LEN = 24;

const cache = new Map(); // slug -> Promise<data|null>
let root = null;
let panel = null;
let titlesEl = null;
let subEl = null;
let tabsEl = null;
let bodyEl = null;
let copyBtn = null;
let session = null; // { token, trigger, prevOverflow, onClose, page, pages, slug }
let seq = 0;

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function loadEvidence(slug) {
  if (!slug) return Promise.resolve(null);
  if (!cache.has(slug)) {
    cache.set(slug, fetch(EV_URL(slug))
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null));
  }
  return cache.get(slug);
}

// 热点路径：阅读页/复习页翻页时预热，避免打开抽屉才等待
export function prefetchEvidence(slug) {
  return loadEvidence(slug);
}

// ---------- DOM 骨架（单例） ----------

function ensureRoot() {
  if (root) return;

  root = document.createElement('div');
  root.className = 'ev-root';
  root.hidden = true;
  root.innerHTML = `
    <button class="ev-scrim" type="button" tabindex="-1" aria-label="关闭原文" data-ev-close></button>
    <aside class="ev-panel" role="dialog" aria-modal="true" aria-labelledby="ev-title" tabindex="-1">
      <header class="ev-head">
        <div class="ev-titles">
          <div class="ev-kicker">原文</div>
          <h2 class="ev-title" id="ev-title">原文</h2>
          <div class="ev-sub"></div>
        </div>
        <button class="ev-close" type="button" aria-label="关闭原文" data-ev-close>✕</button>
      </header>
      <div class="ev-tabs" role="tablist" aria-label="命中页码"></div>
      <div class="ev-body" id="ev-body" role="tabpanel" aria-live="polite"></div>
      <footer class="ev-foot">
        <button class="ev-act" type="button" id="ev-copy">复制页码</button>
        <span class="ev-hint">PDF 抽取文本，未做改写</span>
      </footer>
    </aside>`;
  document.body.appendChild(root);

  panel = root.querySelector('.ev-panel');
  titlesEl = root.querySelector('.ev-title');
  subEl = root.querySelector('.ev-sub');
  tabsEl = root.querySelector('.ev-tabs');
  bodyEl = root.querySelector('.ev-body');
  copyBtn = root.querySelector('#ev-copy');

  root.querySelectorAll('[data-ev-close]').forEach((el) => {
    el.addEventListener('click', close);
  });
  tabsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.ev-tab');
    if (btn) showPage(Number(btn.dataset.p));
  });
  copyBtn.addEventListener('click', copyPageRef);
  document.addEventListener('keydown', onKey, true);
}

function focusables() {
  return [...panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.disabled && el.offsetParent !== null);
}

function onKey(e) {
  if (!root || root.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); close(); return; }
  if (e.key !== 'Tab') return;
  const list = focusables();
  const active = document.activeElement;
  if (!list.length) { e.preventDefault(); panel.focus({ preventScroll: true }); return; }
  const first = list[0];
  const last = list[list.length - 1];
  const outside = !panel.contains(active);
  if (e.shiftKey) {
    if (outside || active === first) { e.preventDefault(); last.focus({ preventScroll: true }); }
  } else if (outside || active === last) {
    e.preventDefault(); first.focus({ preventScroll: true });
  }
}

// ---------- 渲染 ----------

function renderState(title, tip) {
  tabsEl.innerHTML = '';
  bodyEl.innerHTML = `
    <div class="ev-state">
      <div class="big">${escapeHtml(title)}</div>
      ${tip ? `<div>${escapeHtml(tip)}</div>` : ''}
    </div>`;
}

const onlyDigits = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

// D5：精确子串，不做模糊匹配或编辑距离
// 唯一的一次「归一」是折叠空白：PDF 抽取文本会在任意位置断行
// （如「还能清楚认识到当前的挑战，并提供应对\n挑战的途径」），逐字节 indexOf
// 会把同一段落判成不命中。折叠时同时记录每个字符在原文的下标，命中后再映射
// 回原文区间，因此高亮出来的仍是原文的真实字节。
function fold(text) {
  let out = '';
  const map = [];
  let prevSpace = true; // 丢弃前导空白
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      if (!prevSpace) { out += ' '; map.push(i); prevSpace = true; }
      continue;
    }
    out += ch;
    map.push(i);
    prevSpace = false;
  }
  return { out, map };
}

// 返回原文下标区间 { start, end }，未命中返回 null
function locate(text, probe) {
  if (probe.length < 6) return null;
  const direct = text.indexOf(probe); // 快路径：原文里逐字就有
  if (direct !== -1) return { start: direct, end: direct + probe.length };
  const folded = fold(text);
  const at = folded.out.indexOf(probe);
  if (at === -1) return null;
  const start = folded.map[at];
  const end = (folded.map[at + probe.length - 1] ?? start) + 1;
  return { start, end };
}

function highlight(text, claimText) {
  const probe = String(claimText || '').replace(/\s+/g, ' ').trim().slice(0, HL_LEN);
  const hit = locate(text, probe);
  if (!hit) return { html: escapeHtml(text), hit: false };
  return {
    html: escapeHtml(text.slice(0, hit.start))
      + `<mark>${escapeHtml(text.slice(hit.start, hit.end))}</mark>`
      + escapeHtml(text.slice(hit.end)),
    hit: true,
  };
}

function showPage(p) {
  if (!session) return;
  const { byPage } = session;
  const page = byPage.get(p) || byPage.get(session.pages[0]);
  if (!page) { renderState('该页原文缺失'); return; }

  session.page = page.p;
  const hit = highlight(page.text, session.claimText);

  tabsEl.innerHTML = session.pages
    .map((n) => `<button class="ev-tab" type="button" role="tab" aria-selected="${n === page.p}" data-p="${n}">P${n}</button>`)
    .join('') + (session.pages.length > 1 ? `<span class="ev-tabs-note">${session.pages.length} 处命中</span>` : '');

  bodyEl.innerHTML = `
    <div class="ev-page-meta">
      <span>PDF 第 ${page.p} 页${hit.hit ? ' · 已定位到本页依据' : ''}</span>
      <span class="rv">${page.text.length} 字</span>
    </div>
    <pre class="ev-text">${hit.html}</pre>`;

  if (hit.hit) {
    const mark = bodyEl.querySelector('mark');
    if (mark) {
      // 命中位置可能在本页中段：直接滚过去，否则用户看不到高亮
      mark.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
  } else {
    bodyEl.scrollTop = 0;
  }

  const active = tabsEl.querySelector('.ev-tab[aria-selected="true"]');
  if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'center' });
}

async function copyPageRef() {
  if (!session) return;
  const label = `PDF 第${session.page}页`;
  try {
    await navigator.clipboard.writeText(label);
    toast('已复制：' + label);
  } catch {
    window.prompt('复制页码：', label);
  }
}

let toastTimer = null;
function toast(msg) {
  let el = document.querySelector('.ev-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'ev-toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- 开关 ----------

function close() {
  if (!root || root.hidden || !session) return;
  const s = session;
  session = null;
  root.hidden = true;
  tabsEl.innerHTML = '';
  bodyEl.innerHTML = '';
  document.body.style.overflow = s.prevOverflow;
  const back = s.trigger;
  if (back && typeof back.focus === 'function') back.focus({ preventScroll: true });
  if (typeof s.onClose === 'function') s.onClose();
}

export async function openEvidence(opts = {}) {
  const slug = opts.slug;
  const title = opts.title || '原文';
  if (!slug) return;

  ensureRoot();
  if (session) close();

  const trigger = opts.trigger || document.activeElement;
  const token = ++seq;
  session = {
    token,
    trigger,
    prevOverflow: document.body.style.overflow,
    onClose: opts.onClose,
    slug,
    claimText: opts.claimText || '',
    page: 0,
    pages: [],
  };

  root.hidden = false;
  document.body.style.overflow = 'hidden';

  titlesEl.textContent = title;
  subEl.textContent = opts.subtitle || '';
  copyBtn.disabled = true;
  renderState('正在载入原文…');

  const data = await loadEvidence(slug);
  if (!session || session.token !== token) return; // 期间被关闭或重新打开

  if (!data || !Array.isArray(data.pages) || !data.pages.length) {
    renderState('该书的原文数据不可用', '这本书没有 learnkb 原文，或构建时未产出证据层');
    return;
  }

  const byPage = new Map(data.pages.map((p) => [p.p, p]));
  const wanted = (Array.isArray(opts.pages) ? opts.pages : [])
    .map(onlyDigits)
    .filter((p) => p && byPage.has(p));

  const focus = onlyDigits(opts.focusPage);
  // D3：focusPage 不在锚点集合内时回落到首个锚点页，不擅自扩充集合
  let pages = [...new Set(wanted)].sort((a, b) => a - b);

  // 门面页/搜索页只知道条目 id，页码由 anchors 反查（不猜）
  if (!pages.length && opts.anchor) {
    const bucket = (data.anchors || {})[opts.anchor.kind] || {};
    const list = bucket[opts.anchor.id];
    if (Array.isArray(list)) {
      pages = [...new Set(list.map(onlyDigits).filter((p) => p && byPage.has(p)))].sort((a, b) => a - b);
    }
    if (!pages.length) {
      renderState('该条目没有页码锚点', '原文出处未能解析出页码，不做猜测定位');
      copyBtn.disabled = true;
      return;
    }
  }

  if (!pages.length) pages = [focus && byPage.has(focus) ? focus : data.pages[0].p];

  session.pages = pages;
  session.byPage = byPage;
  // 初始页的选择顺序：
  //   1. 显式指定的页（深链 #u05@p64、点「原文 P63」）—— 用户要哪页就给哪页
  //   2. 能定位到原文引文的页 —— 引文常常落在锚点集合的第二页，先到那一页才有高亮
  //   3. 首个有实质内容的页 —— 跳过分部扉页这类超短页（「第一部分」仅 15 字）
  //   4. 锚点集合第一页
  // 始终不越出锚点集合。
  const probe = String(session.claimText || '').replace(/\s+/g, ' ').trim().slice(0, HL_LEN);
  const quotePage = probe.length >= 6
    ? pages.find((p) => !!locate(byPage.get(p)?.text || '', probe))
    : 0;
  session.page = pages.includes(focus)
    ? focus
    : (quotePage || pages.find((p) => (byPage.get(p)?.text || '').length >= 40) || pages[0]);

  titlesEl.textContent = title;
  subEl.textContent = opts.subtitle || `${data.title || ''} · ${data.pageCount} 页原文`;
  copyBtn.disabled = false;
  showPage(session.page);
  panel.focus({ preventScroll: true });
}

// 供深链场景使用：按 hash 里的页码直接展开
export function isOpen() {
  return !!root && !root.hidden;
}
