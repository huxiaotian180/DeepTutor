// home.js — 书架首页逻辑
// 读 /data/manifest.json 渲染书架；带 ?q= 打开时搜索结果在首页内联展开，书架暂时收起。
// 首页没有搜索输入框，入口是顶栏搜索按钮与独立搜索页。

import { stats, validIdsOf } from './review-store.js';
import { latestBook } from './progress-store.js';

const shelfViewport = document.getElementById('shelf-viewport');
const shelfPager = document.getElementById('shelf-pager');
const shelfPos = document.getElementById('shelf-pos');
const shelfEl = document.getElementById('shelf');
const filterBarEl = document.getElementById('filter-bar');
const browseEl = document.getElementById('browse');
const searchSection = document.getElementById('home-search');
const searchMetaEl = document.getElementById('home-search-meta');
const searchResultsEl = document.getElementById('home-search-results');
const searchClearEl = document.getElementById('home-search-clear');

let allBooks = [];
let allCollections = [];
let shelfPage = 0;
let shelfPageCount = 1;
let lastShelfCols = 0;
let suppressCardClick = false;

const SEARCH_LIMIT = 18;
const SEARCH_BOOK_COLORS = [
  '#4d68a8', '#a94f65', '#4f806f', '#af7a3a', '#6b5b95',
  '#2c6e7f', '#8b4a5e', '#5a6e3a', '#3d5a80',
];
const SEARCH_TYPE_LABELS = {
  glossary: '术语', unit: '章节', framework: '框架',
  methodology: '核心模型', method: '方法',
};
const SEARCH_TYPE_WEIGHT = {
  glossary: 30, framework: 20, method: 12, unit: 10, methodology: 5,
};

let searchIndex = null;
let searchIndexPromise = null;
let searchTimer = null;
let searchSeq = 0;

searchClearEl.addEventListener('click', () => {
  clearSearch();
});

// ---------- 首页内联搜索 ----------

function loadSearchIndex() {
  if (!searchIndexPromise) {
    searchIndexPromise = fetch('/data/search-index.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        searchIndex = data.entries || [];
        return searchIndex;
      });
  }
  return searchIndexPromise;
}

function scoreSearch(entries, query) {
  const keywords = query.toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [];

  for (const entry of entries) {
    const title = (entry.title || '').toLowerCase();
    const body = (entry.body || '').toLowerCase();
    let score = 0;
    let allMatch = true;

    for (const kw of keywords) {
      const inTitle = title.includes(kw);
      const inBody = body.includes(kw);
      if (!inTitle && !inBody) { allMatch = false; break; }
      if (inTitle) {
        score += 100;
        if (title.startsWith(kw)) score += 50;
      }
      if (inBody) {
        let count = 0;
        let pos = body.indexOf(kw);
        while (pos !== -1 && count < 12) {
          count++;
          pos = body.indexOf(kw, pos + 1);
        }
        score += 8 + count * 3;
      }
    }

    if (!allMatch) continue;
    score += SEARCH_TYPE_WEIGHT[entry.type] || 0;
    scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return { scored, keywords };
}

function renderSearchResults(scored, keywords, query) {
  if (!scored.length) {
    searchMetaEl.textContent = `没有找到「${query}」`;
    searchResultsEl.innerHTML = `
      <div class="search-empty">
        <div class="big">没有找到「${escapeHtml(query)}」相关结果</div>
        <div class="tip">试试更短的关键词，比如一个概念或一个动作</div>
      </div>`;
    return;
  }

  const shown = scored.slice(0, SEARCH_LIMIT);
  const collectionOf = new Map(allBooks.map((b) => [b.slug, b.collectionId || '']));
  const groups = new Map(); // 一级 id -> 结果条目
  for (const item of shown) {
    const cid = collectionOf.get(item.entry.book) || '';
    if (!groups.has(cid)) groups.set(cid, []);
    groups.get(cid).push(item);
  }

  const order = allCollections.map((c) => c.id).filter((id) => groups.has(id));
  for (const id of groups.keys()) if (!order.includes(id)) order.push(id);

  const groupsHtml = order.map((cid) => {
    const items = groups.get(cid);
    const collection = allCollections.find((c) => c.id === cid);
    const idx = allCollections.findIndex((c) => c.id === cid);
    const color = SEARCH_BOOK_COLORS[(idx < 0 ? 0 : idx) % SEARCH_BOOK_COLORS.length];
    const title = collection ? collection.title : '未分组';
    const href = collection ? `/c/${collection.id}/index.html` : '/index.html';
    return `
      <div class="result-group">
        <div class="result-group-header">
          <span class="dot" style="background:${color}"></span>
          <span class="book-title"><a href="${href}">${escapeHtml(title)}</a></span>
          <span class="count">${items.length} 条</span>
        </div>
        <div class="result-list">
          ${items.map(({ entry }) => renderSearchItem(entry, keywords)).join('')}
        </div>
      </div>`;
  }).join('');

  const more = scored.length > shown.length
    ? `<a class="home-search-all" href="/search/?q=${encodeURIComponent(query)}">还有 ${scored.length - shown.length} 条，在完整搜索页查看 →</a>`
    : '';

  searchMetaEl.textContent = scored.length > shown.length
    ? `找到 ${scored.length} 条结果 · 关键词「${query}」· 先看前 ${shown.length} 条`
    : `找到 ${scored.length} 条结果 · 关键词「${query}」`;
  searchResultsEl.innerHTML = groupsHtml + more;
}

function renderSearchItem(entry, keywords) {
  const label = SEARCH_TYPE_LABELS[entry.type] || entry.type;
  const title = highlight(escapeHtml(entry.title || '(无标题)'), keywords);
  const snippet = makeSnippet(entry.body || '', keywords);
  const snippetHtml = highlight(escapeHtml(snippet), keywords);
  const book = allBooks.find((b) => b.slug === entry.book);
  const hasUnits = book ? (book.hasUnits !== undefined ? book.hasUnits : !!book.hasLearnkb) : false;
  const anchor = entry.anchor || '';
  const cid = book?.collectionId ? `c=${encodeURIComponent(book.collectionId)}` : '';

  let link;
  let linkLabel;
  if (entry.type === 'unit' && hasUnits) {
    link = `/book/${entry.book}/read/${cid ? `?${cid}` : ''}#${entry.unitId || anchor.replace(/^unit-/, '')}`;
    linkLabel = '在阅读页查看 →';
  } else if (entry.type === 'method') {
    link = `/methods/?m=${encodeURIComponent(anchor)}${cid ? `&${cid}` : ''}`;
    linkLabel = '在方法库查看 →';
  } else {
    link = `/book/${entry.book}/${cid ? `?${cid}` : ''}#${anchor}`;
    linkLabel = '在书页查看 →';
  }

  return `
    <article class="result-item">
      <div class="top-row">
        <span class="type-badge ${entry.type}">${label}</span>
        <span class="title">${title}</span>
        ${book ? `<span class="result-book">《${escapeHtml(book.title)}》</span>` : ''}
      </div>
      ${snippetHtml ? `<div class="snippet">${snippetHtml}</div>` : ''}
      <div class="links">
        <a href="${link}">${linkLabel}</a>
      </div>
    </article>`;
}

function highlight(escapedText, keywords) {
  let out = escapedText;
  for (const kw of keywords) {
    if (!kw) continue;
    const re = new RegExp(escapeRegex(escapeHtml(kw)), 'gi');
    out = out.replace(re, (m) => `<mark>${m}</mark>`);
  }
  return out;
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function makeSnippet(body, keywords, radius = 70) {
  if (!body) return '';
  const lower = body.toLowerCase();
  let pos = -1;
  for (const kw of keywords) {
    const p = lower.indexOf(kw.toLowerCase());
    if (p !== -1) { pos = p; break; }
  }
  if (pos === -1) return body.slice(0, radius * 2);
  const start = Math.max(0, pos - radius);
  const end = Math.min(body.length, pos + radius);
  return (start > 0 ? '…' : '') + body.slice(start, end) + (end < body.length ? '…' : '');
}

async function runSearch(raw, opts = {}) {
  const query = String(raw || '').trim();
  if (!query) {
    clearSearch();
    return;
  }

  enterSearchMode();
  syncSearchUrl(query);
  const seq = ++searchSeq;
  searchMetaEl.textContent = '正在搜索…';
  searchResultsEl.innerHTML = '';

  try {
    const entries = await loadSearchIndex();
    if (seq !== searchSeq) return;
    const { scored, keywords } = scoreSearch(entries, query);
    renderSearchResults(scored, keywords, query);
    if (opts.scroll) scrollToSearchResults();
  } catch (err) {
    if (seq !== searchSeq) return;
    searchMetaEl.textContent = '';
    searchResultsEl.innerHTML = `
      <div class="search-empty">
        <div class="big">搜索索引加载失败</div>
        <div class="tip">${escapeHtml(err.message)}</div>
      </div>`;
  }
}

function clearSearch() {
  clearTimeout(searchTimer);
  searchSeq++;
  syncSearchUrl('');
  searchSection.hidden = true;
  browseEl.hidden = false;
  searchMetaEl.textContent = '';
  searchResultsEl.innerHTML = '';
}

function enterSearchMode() {
  browseEl.hidden = true;
  searchSection.hidden = false;
}

function syncSearchUrl(query) {
  const url = new URL(window.location.href);
  if (query) url.searchParams.set('q', query);
  else url.searchParams.delete('q');
  window.history.replaceState({}, '', url);
}

function scrollToSearchResults() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  searchSection.scrollIntoView({
    behavior: reduce ? 'auto' : 'smooth',
    block: 'start',
  });
}

// 分享/刷新带 ?q= 时直接进入结果态；等 manifest 就绪后再渲染，书名与分组顺序才正确
const initialQuery = new URLSearchParams(window.location.search).get('q');
if (initialQuery) {
  enterSearchMode();
  searchMetaEl.textContent = '正在搜索…';
}

// 书架翻页：书架只占一排，其余靠轨道 translateX 切换，不跳页也不整页滚动
shelfPager.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-step]');
  if (!btn || btn.disabled) return;
  goShelfPage(shelfPage + Number(btn.dataset.step));
});

// 横向拖动也能翻页（阈值 48px）；拖动结束后抑制随之而来的卡片点击，避免误进详情
let dragStartX = null;
shelfViewport.addEventListener('pointerdown', (e) => { dragStartX = e.clientX; });
shelfViewport.addEventListener('pointerup', (e) => {
  if (dragStartX === null) return;
  const dx = e.clientX - dragStartX;
  dragStartX = null;
  if (Math.abs(dx) < 48) return;
  suppressCardClick = true;
  setTimeout(() => { suppressCardClick = false; }, 0);
  goShelfPage(shelfPage + (dx < 0 ? 1 : -1));
});
window.addEventListener('pointercancel', () => { dragStartX = null; });

// 断点变化会改变每页本数，需要重排并回到第一页（等 resize 停下来再算）
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const cols = shelfCols();
    if (cols === lastShelfCols || !allCollections.length) return;
    shelfPage = 0;
    renderShelf();
  }, 150);
});

async function load() {
  try {
    const manifest = await fetch('/data/manifest.json').then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });
    allBooks = manifest.books || [];
    allCollections = manifest.collections || [];
    const ledeEl = document.getElementById('hero-lede');
    if (ledeEl) ledeEl.textContent = manifest.count === 0
      ? '书架还是空的，有书之后这里会按问题帮你找答案。'
      : `已整理 ${allCollections.length} 个系列、${manifest.count} 本书，按问题帮你找答案。`;
    renderFootStats();
    renderFilters();
    renderShelf();
    renderResumeStrip();
    renderReviewStrip();
  } catch (err) {
    shelfEl.innerHTML = `<div class="error-box">加载失败：${err.message}<br><br>请确认已运行 <code>node build.mjs</code> 并通过 HTTP 服务访问（不能直接 file:// 打开）。</div>`;
  }
}

// 知识库规模放页脚：首屏只留一句「已整理 N 本书」。
function renderFootStats() {
  const host = document.getElementById('foot-stats');
  const foot = document.getElementById('home-foot');
  if (!host || !foot) return;
  const sum = (key) => allBooks.reduce((n, b) => n + (b.counts?.[key] || 0), 0);
  host.textContent = `知识库规模：${allCollections.length} 个系列、${allBooks.length} 本书、${sum('units')} 阅读单元、${sum('glossary')} 术语`;
  foot.hidden = false;
}

function renderFilters() {
  // 清空旧 chip（保留 label）
  filterBarEl.querySelectorAll('.tag-chip').forEach(el => el.remove());

  // 系列名即入口：点击直接进入对应系列页
  for (const c of allCollections) {
    const chip = document.createElement('a');
    chip.className = 'tag-chip';
    chip.textContent = c.title;
    chip.href = `/c/${encodeURIComponent(c.id)}/index.html`;
    filterBarEl.appendChild(chip);
  }

  const countEl = document.getElementById('filter-count');
  if (countEl) countEl.textContent = `${allCollections.length} 个系列`;
}

// 首页续读条：只显示最后打开且仍在架上的书；没有正文的书不引导
function renderResumeStrip() {
  const host = document.getElementById('resume-strip');
  const nameEl = document.getElementById('resume-book');
  const linkEl = document.getElementById('resume-link');
  if (!host || !nameEl || !linkEl) return;
  try {
    const last = latestBook();
    if (!last) return;
    const book = allBooks.find((b) => b.slug === last.slug);
    if (!book || book.hasUnits === false) return;
    nameEl.textContent = `《${book.title}》`;
    linkEl.href = `/book/${encodeURIComponent(book.slug)}/read/#${encodeURIComponent(last.unitId)}`;
    host.hidden = false;
  } catch {
    // 本地存储异常不影响书架
  }
}

// 首页待复习条：本地有记录时按 review-index.json 对账，孤儿卡不计入到期数；
// 无记录不请求索引，请求失败回退本地计数（不影响书架）
async function renderReviewStrip() {
  const host = document.getElementById('review-strip');
  const num = document.getElementById('review-due');
  if (!host || !num) return;
  try {
    const local = stats();
    if (!local.total) return; // 从未复习：保持 hidden
    let st = local;
    try {
      const res = await fetch('/data/review-index.json');
      if (res.ok) {
        const validIds = validIdsOf(await res.json());
        if (validIds) st = stats(validIds);
      }
    } catch {
      // 索引不可用：沿用本地口径
    }
    if (!st.due) return;
    num.textContent = String(st.due);
    host.hidden = false;
  } catch {
    // 本地存储异常不影响书架渲染
  }
}

// 每页几本由 CSS 的 --shelf-cols 决定，避免断点在 CSS 与 JS 两处各写一份
function shelfCols() {
  const v = parseInt(getComputedStyle(shelfEl).getPropertyValue('--shelf-cols'), 10);
  return Number.isFinite(v) && v > 0 ? v : 4;
}

function goShelfPage(target) {
  const next = Math.max(0, Math.min(target, shelfPageCount - 1));
  if (next === shelfPage) return;
  shelfPage = next;
  applyShelfPage();
}

function applyShelfPage() {
  shelfEl.style.transform = `translateX(${-shelfPage * 100}%)`;
  // 先刷新文案与按钮态，最后再决定显隐：隐藏不等于清空，否则会残留旧页码
  if (shelfPos) shelfPos.textContent = `${shelfPage + 1} / ${shelfPageCount}`;
  shelfPager.querySelectorAll('[data-step]').forEach((b) => {
    b.disabled = Number(b.dataset.step) < 0 ? shelfPage <= 0 : shelfPage >= shelfPageCount - 1;
  });
  shelfPager.hidden = shelfPageCount <= 1;
}

function renderShelf() {
  const collections = allCollections;

  if (collections.length === 0) {
    shelfEl.innerHTML = '<div class="shelf-empty"><strong>书架还是空的</strong><p>还没有系列可以显示，添加内容后重新构建即可。</p></div>';
    shelfPage = 0;
    shelfPageCount = 1;
    applyShelfPage();
    return;
  }

  const per = shelfCols();
  lastShelfCols = per;
  const pages = [];
  for (let i = 0; i < collections.length; i += per) pages.push(collections.slice(i, i + per));
  shelfPageCount = pages.length;
  shelfPage = Math.min(shelfPage, shelfPageCount - 1);

  shelfEl.innerHTML = pages.map((page) => `
    <div class="shelf-page" style="--page-cols:${Math.min(per, page.length)}">
      ${page.map(collectionCardHtml).join('')}
    </div>`).join('');

  // 卡片本身是 <a>，浏览器负责跳转与键盘激活；这里只拦拖动翻页后的误点
  shelfEl.querySelectorAll('.book-card').forEach(card => {
    card.addEventListener('click', (e) => {
      if (suppressCardClick) e.preventDefault(); // 刚才是拖动翻页，不是点书
    });
  });

  applyShelfPage();
}

function collectionUnits(collection) {
  return (collection.books || []).reduce((sum, slug) => {
    const book = allBooks.find((b) => b.slug === slug);
    return sum + (book?.counts?.units || 0);
  }, 0);
}

function collectionCardHtml(c) {
  const units = collectionUnits(c);
  const bookCount = (c.books || []).length;
  return `
    <a class="book-card collection-card" href="/c/${encodeURIComponent(c.id)}/index.html" data-collection="${escapeAttr(c.id)}">
      <img class="cover" src="${escapeHtml(c.cover)}" alt="${escapeAttr(c.title)} 封面" loading="lazy">
      <div class="body">
        ${c.eyebrow ? `<p class="creator">${escapeHtml(c.eyebrow)}</p>` : ''}
        <h2 class="title">${escapeHtml(c.title)}</h2>
        <p class="lede">${escapeHtml(c.subtitle || c.lede || '')}</p>
        ${(c.tags || []).length ? `<div class="tags">
          ${(c.tags || []).map(t => `<span class="tag">${escapeHtml(t)}</span>`).join('')}
        </div>` : ''}
        <div class="meta-row">
          <span>${bookCount} 门内容</span>
          <span>${units} 单元</span>
        </div>
      </div>
    </a>
  `;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function escapeAttr(s) { return escapeHtml(s); }

load().then(() => {
  if (initialQuery) runSearch(initialQuery);
});
