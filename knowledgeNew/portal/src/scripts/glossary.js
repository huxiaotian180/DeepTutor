// glossary.js — 术语库：读取构建期统一生成的 data/glossary.json
// 解析在构建流程里完成（兼容各书 glossary.md 的写法），前端负责搜索、分页与展开/收起。

import { mountCollectionSwitch, pickCollection, requestedCollectionId } from './collection-scope.js';
import { mountPager, updatePager, paginate } from './pager.js';

const BOOK_COLORS = [
  '#4d68a8', '#a94f65', '#4f806f', '#af7a3a', '#6b5b95',
  '#2c6e7f', '#8b4a5e', '#5a6e3a', '#3d5a80',
];

const $ = (id) => document.getElementById(id);
const subEl = $('lib-sub');
const inputEl = $('q');
const bookSelectEl = $('book-select');
const metaEl = $('meta');
const contentEl = $('content');
const pagerEl = $('pager');
const toggleAllBtn = $('toggle-all');

const PAGE_SIZE = 10;

let entries = [];        // 当前系列的全部词条
let filtered = [];       // 搜索/按书筛选后的结果
let bookMeta = new Map(); // slug -> { title, notes, firstIndex, color }
let showTitle = false;
let query = '';
let bookFilter = '';
let pageCount = 1;
let page = 1;
let pagerUi = null;
let searchTimer = null;
// 展开状态按词条 DOM id 记录，翻页后仍然保持
const openSet = new Set();

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function termDomId(slug, term) {
  return `g-${slug}-${term.id || ''}`;
}

// 扁平化所有词条：分页作用在「全部书的首尾相接列表」上，同一本书可能跨页
function buildEntries(books, bySlug) {
  const list = [];
  bookMeta = new Map();
  for (const b of books) {
    const g = bySlug.get(b.slug);
    const firstIndex = list.length;
    bookMeta.set(b.slug, {
      title: g.title || b.title || b.slug,
      notes: g.notes || [],
      firstIndex,
      color: b.color,
    });
    for (const t of g.terms || []) list.push({ slug: b.slug, term: t });
  }
  return list;
}

function renderTerm(e) {
  const id = termDomId(e.slug, e.term);
  const bodyId = `${id}-def`;
  const open = openSet.has(id);
  return `
    <li class="g-term${open ? ' is-open' : ''}" id="${escapeHtml(id)}">
      <button class="g-term-toggle" type="button" aria-expanded="${open}" aria-controls="${escapeHtml(bodyId)}">
        <span class="g-term-name">${escapeHtml(e.term.name)}</span>
        <svg class="g-term-chevron" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="g-term-body" id="${escapeHtml(bodyId)}">
        <div class="g-term-body-inner">
          <div class="g-term-def">${escapeHtml(e.term.def)}</div>
        </div>
      </div>
    </li>`;
}

function matchEntry(e, keywords) {
  if (keywords.length === 0) return true;
  const hay = `${e.term.name || ''} ${e.term.def || ''}`.toLowerCase();
  return keywords.every((k) => hay.includes(k));
}

function renderPage() {
  const slice = paginate(filtered, page, PAGE_SIZE);
  page = slice.page;
  pageCount = slice.pageCount;
  const { start, items } = slice;

  const range = filtered.length > PAGE_SIZE
    ? ` · 当前第 <strong>${start + 1}–${start + items.length}</strong> 条`
    : '';
  metaEl.innerHTML = (query || bookFilter
    ? `筛选出 <strong>${filtered.length}</strong> 条术语`
    : `共 <strong>${filtered.length}</strong> 条术语`) + range;

  if (filtered.length === 0) {
    contentEl.innerHTML = entries.length === 0
      ? '<div class="lib-empty"><div class="big">暂无术语表</div></div>'
      : '<div class="lib-empty"><div class="big">没有匹配的术语</div><div>换个关键词试试</div></div>';
    syncToggleLabel();
    if (pagerUi) updatePager(pagerEl, pagerUi, { page, pageCount, pageSize: PAGE_SIZE, total: 0 });
    return;
  }

  // 同一本书的词条在本页内可能被拆成前后两段，按出现顺序合并相邻段
  const groups = [];
  for (const e of items) {
    const last = groups[groups.length - 1];
    if (last && last.slug === e.slug) last.terms.push(e);
    else groups.push({ slug: e.slug, terms: [e] });
  }
  // 分组标题上的条数跟随筛选结果
  const counts = new Map();
  for (const e of filtered) counts.set(e.slug, (counts.get(e.slug) || 0) + 1);

  contentEl.innerHTML = groups.map((g) => {
    const meta = bookMeta.get(g.slug) || {};
    const end = start + PAGE_SIZE;
    // 书的说明只在它第一页、且没有筛选时出现，避免每页重复
    const notes = !query && !bookFilter && meta.firstIndex >= start && meta.firstIndex < end
      ? (meta.notes || []).map((n) => `<p class="glossary-note">${escapeHtml(n)}</p>`).join('')
      : '';
    const head = showTitle
      ? `<div class="lib-group-header">
          <span class="dot" style="background:${meta.color || 'var(--accent)'}"></span>
          <h2 class="book-title">${escapeHtml(meta.title || g.slug)}</h2>
          <span class="count">${counts.get(g.slug) || 0} 条</span>
        </div>`
      : '';
    return `<section class="glossary-book">
      ${notes}
      ${head}
      <ul class="g-list">${g.terms.map(renderTerm).join('')}</ul>
    </section>`;
  }).join('');

  if (pagerUi) updatePager(pagerEl, pagerUi, { page, pageCount, pageSize: PAGE_SIZE, total: filtered.length });
  syncToggleLabel();
}

function applyFilters(resetPage = true) {
  const keywords = query.toLowerCase().split(/\s+/).filter(Boolean);
  filtered = entries.filter((e) => {
    if (bookFilter && e.slug !== bookFilter) return false;
    return matchEntry(e, keywords);
  });
  if (resetPage) page = 1;
  syncUrl();
  renderPage();
}

function populateBookSelect() {
  const counts = new Map();
  for (const e of entries) counts.set(e.slug, (counts.get(e.slug) || 0) + 1);
  // 只有一本书时，「按书筛选」没有可筛的东西，直接收起
  if (counts.size <= 1) {
    bookSelectEl.hidden = true;
    return;
  }
  bookSelectEl.hidden = false;
  for (const [slug, meta] of bookMeta) {
    if (!counts.has(slug)) continue;
    const opt = document.createElement('option');
    opt.value = slug;
    opt.textContent = `${meta.title}（${counts.get(slug)}）`;
    bookSelectEl.appendChild(opt);
  }
}

// ---------- 展开 / 收起 ----------

function toggleTerm(row) {
  if (!row) return;
  const open = row.classList.toggle('is-open');
  if (open) openSet.add(row.id);
  else openSet.delete(row.id);
  row.querySelector('.g-term-toggle')?.setAttribute('aria-expanded', String(open));
  syncToggleLabel();
}

// 一枚开关：本页全开就折叠，否则展开
function syncToggleLabel() {
  if (!toggleAllBtn) return;
  const rows = [...contentEl.querySelectorAll('.g-term')];
  toggleAllBtn.hidden = rows.length === 0;
  const allOpen = rows.length > 0 && rows.every((r) => r.classList.contains('is-open'));
  toggleAllBtn.textContent = allOpen ? '全部折叠' : '全部展开';
  toggleAllBtn.setAttribute('aria-label', allOpen ? '折叠本页全部术语' : '展开本页全部术语');
}

contentEl.addEventListener('click', (e) => {
  const row = e.target.closest('.g-term-toggle')?.closest('.g-term');
  if (row) toggleTerm(row);
});

toggleAllBtn?.addEventListener('click', () => {
  const rows = [...contentEl.querySelectorAll('.g-term')];
  const allOpen = rows.length > 0 && rows.every((r) => r.classList.contains('is-open'));
  for (const row of rows) {
    row.classList.toggle('is-open', !allOpen);
    row.querySelector('.g-term-toggle')?.setAttribute('aria-expanded', String(!allOpen));
    if (allOpen) openSet.delete(row.id);
    else openSet.add(row.id);
  }
  syncToggleLabel();
});

function locateHash() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw) return -1;
  let id = raw;
  try { id = decodeURIComponent(raw); } catch {}
  return entries.findIndex((e) => termDomId(e.slug, e.term) === id);
}

// 搜索深链：术语页是异步渲染，原生锚点不会自动滚动，需要渲染后手动定位并高亮
function applyHash() {
  const id = location.hash.replace(/^#/, '');
  if (!id) return;
  const el = document.getElementById(id);
  if (!el) return;
  // 深链指向的词条默认是收起的，落点必须先把释义打开
  if (!el.classList.contains('is-open')) {
    openSet.add(id);
    el.classList.add('is-open');
    el.querySelector('.g-term-toggle')?.setAttribute('aria-expanded', 'true');
    syncToggleLabel();
  }
  el.scrollIntoView({ block: 'center' });
  el.classList.add('hash-hit');
  setTimeout(() => el.classList.remove('hash-hit'), 2400);
}

function goPage(raw) {
  const next = raw === 'prev' ? page - 1 : raw === 'next' ? page + 1 : Number(raw);
  const target = Math.min(Math.max(1, next || 1), pageCount);
  if (target === page) return;
  page = target;
  syncUrl();
  renderPage();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
}

function syncUrl() {
  const url = new URL(location.href);
  if (page > 1) url.searchParams.set('p', String(page));
  else url.searchParams.delete('p');
  url.hash = '';
  history.replaceState(null, '', url);
}

async function main() {
  const [manifest, data] = await Promise.all([
    fetch('/data/manifest.json').then((r) => r.json()),
    fetch('/data/glossary.json').then((r) => r.json()),
  ]);

  // 深链优先：`#g-<slug>-<id>` 指向的书可能不在默认一级里，先按 hash 反查，
  // 命中就切到该书所属一级，否则词条会在过滤阶段被裁掉。
  let hashId = location.hash.replace(/^#/, '');
  try { hashId = decodeURIComponent(hashId); } catch {}
  const focusBook = hashId
    ? (manifest.books || []).find((b) => hashId.startsWith(`g-${b.slug}-`))?.slug || ''
    : '';
  const collection = focusBook
    ? (manifest.collections || []).find((c) => (c.books || []).includes(focusBook)) || null
    : pickCollection(manifest, requestedCollectionId());
  mountCollectionSwitch($('collection-switch'), manifest, collection?.id || '');

  const scope = collection ? new Set(collection.books || []) : null;
  const bySlug = new Map((data.books || []).map((b) => [b.slug, b]));
  const books = [];
  (manifest.books || []).forEach((b, i) => {
    if (scope && !scope.has(b.slug)) return;
    if (!bySlug.has(b.slug)) return;
    books.push({ ...b, color: BOOK_COLORS[i % BOOK_COLORS.length] });
  });

  entries = buildEntries(books, bySlug);
  showTitle = books.length > 1;

  // 说明行：书名数量 + 术语总数，与方法库同一语气
  const bookCount = books.length;
  const scopeText = bookCount > 1 ? `跨 <strong>${bookCount}</strong> 本书的` : '';
  subEl.innerHTML = `${scopeText} <strong>${entries.length}</strong> 个术语；点击卡片看释义`;
  populateBookSelect();

  inputEl.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      query = inputEl.value.trim();
      applyFilters();
    }, 180);
  });
  bookSelectEl.addEventListener('change', () => {
    bookFilter = bookSelectEl.value;
    applyFilters();
  });

  pagerUi = mountPager(pagerEl, { onPage: goPage, onSize: () => {}, sizes: [PAGE_SIZE] });

  filtered = entries;

  // 初始页：hash 命中优先，其次 ?p=，最后第 1 页
  const hit = locateHash();
  const fromUrl = Number(new URLSearchParams(location.search).get('p')) || 1;
  page = hit >= 0 ? Math.floor(hit / PAGE_SIZE) + 1 : fromUrl;
  // 先登记展开状态再渲染，首屏就能直接看到深链词条的释义
  if (hit >= 0) openSet.add(termDomId(entries[hit].slug, entries[hit].term));

  renderPage();
  if (hit >= 0) applyHash();
}

window.addEventListener('hashchange', () => {
  // 深链进来时清掉筛选，否则目标词条可能已经被搜索条件裁掉
  query = '';
  bookFilter = '';
  inputEl.value = '';
  bookSelectEl.value = '';
  filtered = entries;

  const hit = locateHash();
  if (hit >= 0) {
    openSet.add(termDomId(entries[hit].slug, entries[hit].term));
    page = Math.floor(hit / PAGE_SIZE) + 1;
  }
  renderPage();
  applyHash();
});

main().catch((err) => {
  if (pagerEl) pagerEl.hidden = true;
  contentEl.innerHTML = `<div class="lib-empty"><div class="big">加载失败</div><div>${escapeHtml(err.message)}</div></div>`;
});
