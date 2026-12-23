// methods.js — 方法库：跨书聚合可复用方法，卡片可展开步骤、出处与相关规则

import { mountPager, updatePager, paginate } from './pager.js';
import { mountCollectionSwitch, pickCollection, requestedCollectionId } from './collection-scope.js';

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

let bookOrder = [];          // [{slug, title, color}]
let allFamilies = [];        // [{key, domain, title, variants:[{slug, bookTitle, methodId, method}]}]
const unitIndex = new Map();  // `${slug}::${unitId}` -> 单元标题
const termIndex = new Map();  // `${slug}::${glossaryId}` -> 术语名
const openSet = new Set();    // 展开状态的 method key
let query = '';
let bookFilter = '';

// 分页状态：page 是 1 起的页码；pageCount 由 render 回填，供 goPage 夹取
// 每页 6 条，翻页位置固定在列表底部
let page = 1;
let pageSize = 6;
let pageCount = 1;
let pagerUi = null;
let collection = null;
const withC = () => (collection ? `c=${encodeURIComponent(collection.id)}` : '');
// 从全局搜索直达：`?m=<slug>::<methodId>` 钉住单条并展开，`?q=` 预填关键词
const urlParams = new URLSearchParams(location.search);
let focusKey = urlParams.get('m') || '';
let focusCardKey = '';
const preQuery = urlParams.get('q') || '';

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function init() {
  try {
    const [methodsData, manifest, unitsData, searchData] = await Promise.all([
      fetchJson('/data/methods.json'),
      fetchJson('/data/manifest.json'),
      fetchJson('/data/units.json'),
      fetchJson('/data/search-index.json'),
    ]);

    // 让方法卡能就地显示「出处 / 术语」，不用再跳一次页面
    for (const [slug, b] of Object.entries(unitsData.byBook || {})) {
      for (const u of (b.units || [])) unitIndex.set(`${slug}::${u.id}`, u.title || '');
    }
    const searchEntries = Array.isArray(searchData) ? searchData : (searchData.entries || []);
    for (const e of searchEntries) {
      if (e.type !== 'glossary') continue;
      termIndex.set(`${e.book}::${String(e.id).split('::').pop()}`, e.title);
    }

    // 一级集合：只保留当前系列的书与方法变体。
    // 深链优先：`?m=` 指向的书可能不在默认一级里，先按全量方法反查，命中就切到该书所属一级。
    const focusBook = focusKey
      ? (methodsData.families || []).flatMap((f) => f.variants || [])
          .find((v) => `${v.slug}::${v.methodId}` === focusKey)?.slug || ''
      : '';
    collection = focusBook
      ? (manifest.collections || []).find((c) => (c.books || []).includes(focusBook)) || null
      : pickCollection(manifest, requestedCollectionId());
    mountCollectionSwitch($('collection-switch'), manifest, collection?.id || '');
    const collectionScopeSet = collection ? new Set(collection.books || []) : null;

    // 书顺序 + 颜色（以 manifest 为准，颜色按全局顺序保持稳定）
    manifest.books.forEach((b, i) => {
      if (collectionScopeSet && !collectionScopeSet.has(b.slug)) return;
      const color = BOOK_COLORS[i % BOOK_COLORS.length];
      bookOrder.push({ slug: b.slug, title: b.title, color });
    });

    // families 由构建时按 family 归并：同一方法在一本书里是一个变体，多本书就是多版本
    allFamilies = (methodsData.families || []).map((f) => ({
      ...f,
      variants: (f.variants || []).filter((v) => !collectionScopeSet || collectionScopeSet.has(v.slug)),
    })).filter((f) => f.variants.length);
    const slugs = new Set();
    for (const f of allFamilies) {
      for (const v of (f.variants || [])) slugs.add(v.slug);
    }
    const total = allFamilies.length;
    const bookCount = slugs.size;
    const scope = bookCount > 1 ? `跨 <strong>${bookCount}</strong> 本书的` : '';
    subEl.innerHTML = `${scope} <strong>${total}</strong> 个可复用方法；点击卡片看步骤、出处与涉及术语`;
    populateBookSelect();
    bindEvents();
    // 固定每页 6 条，不提供页长切换
    pagerUi = mountPager(pagerEl, { onPage: goPage, onSize: setPageSize, sizes: [6] });

    if (preQuery) { query = preQuery; inputEl.value = preQuery; }
    if (focusKey) {
      // 深链给的是「书 + 方法 id」，先找到它落在哪一族（多本书时同一族可能有多个变体）
      const family = allFamilies.find(f =>
        f.key === focusKey
        || (f.variants || []).some(v => `${v.slug}::${v.methodId}` === focusKey));
      if (family) {
        focusCardKey = family.key;
        openSet.add(family.key);
        if (!query) { query = (family.title || '').trim(); inputEl.value = query; }
      } else {
        focusKey = ''; // 键失效（例如方法 id 改名）就退回普通列表，不卡在空结果
      }
    }

    render();

    if (focusCardKey) {
      const el = contentEl.querySelector(`[data-key="${focusCardKey}"]`);
      if (el) {
        el.scrollIntoView({ block: 'start' });
        el.focus({ preventScroll: true });
      }
    }
  } catch (err) {
    contentEl.innerHTML = `<div class="lib-empty"><div class="big">数据加载失败</div><div>${escapeHtml(err.message)}</div></div>`;
  }
}

function populateBookSelect() {
  const counts = new Map();
  for (const f of allFamilies) {
    // 同一族在跨书归并后只算一次，避免一本书出现两条同族方法时计数翻倍
    for (const slug of new Set((f.variants || []).map(v => v.slug))) {
      counts.set(slug, (counts.get(slug) || 0) + 1);
    }
  }
  // 只有一本书时，「按书筛选」没有可筛的东西，直接收起
  if (counts.size <= 1) {
    bookSelectEl.hidden = true;
    return;
  }
  // 保持 manifest 顺序
  for (const { slug, title } of bookOrder) {
    if (!counts.has(slug)) continue;
    const opt = document.createElement('option');
    opt.value = slug;
    opt.textContent = `${title}（${counts.get(slug)}）`;
    bookSelectEl.appendChild(opt);
  }
}

function bindEvents() {
  let timer = null;
  inputEl.addEventListener('input', () => {
    clearTimeout(timer);
    // 用户一改关键词就不再钉住单条；页码也回第一页，否则可能停在被滤空的页
    focusKey = '';
    focusCardKey = '';
    timer = setTimeout(() => { query = inputEl.value.trim(); page = 1; render(); }, 180);
  });
  bookSelectEl.addEventListener('change', () => {
    bookFilter = bookSelectEl.value;
    page = 1;
    render();
  });
  // 一枚开关按钮：当前页全开就折叠，否则展开
  toggleAllBtn.addEventListener('click', () => {
    const cards = [...contentEl.querySelectorAll('.method-card')];
    const allOpen = cards.length > 0 && cards.every(c => c.classList.contains('open'));
    for (const c of cards) {
      c.classList.toggle('open', !allOpen);
      if (allOpen) openSet.delete(c.dataset.key);
      else openSet.add(c.dataset.key);
      c.querySelector('.method-head')?.setAttribute('aria-expanded', String(!allOpen));
    }
    syncToggleLabel();
  });
  // 事件委托：点卡片切换展开
  // 收起态整张卡片都是热区（原来只有标题条能点，点摘要/空白处没反应）；
  // 展开态只认标题条，否则读步骤时随手点一下正文就会收起来
  contentEl.addEventListener('click', (e) => {
    const card = e.target.closest('.method-card');
    if (!card) return;
    if (e.target.closest('a, button')) return;      // 卡片里以后可能有链接，不抢它们的事
    if ((window.getSelection() || '').toString().trim()) return; // 正在划词选中，不算点击
    if (!e.target.closest('.method-head') && card.classList.contains('open')) return;
    toggleCard(card);
  });
  // 键盘：标题条是 role=button + tabindex=0，Enter/Space 能开合
  contentEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const head = e.target.closest('.method-head');
    if (!head) return;
    e.preventDefault();
    toggleCard(head.closest('.method-card'));
  });
}

function toggleCard(card) {
  if (!card) return;
  const key = card.dataset.key;
  const open = card.classList.toggle('open');
  if (open) openSet.add(key);
  else openSet.delete(key);
  const head = card.querySelector('.method-head');
  if (head) head.setAttribute('aria-expanded', String(open));
  syncToggleLabel();
}

// 开关文案跟着当前页卡片状态走
function syncToggleLabel() {
  const cards = [...contentEl.querySelectorAll('.method-card')];
  const allOpen = cards.length > 0 && cards.every(c => c.classList.contains('open'));
  toggleAllBtn.textContent = allOpen ? '全部折叠' : '全部展开';
  toggleAllBtn.setAttribute('aria-label', allOpen ? '折叠全部方法' : '展开全部方法');
}

function goPage(target) {
  const next = target === 'prev' ? page - 1 : target === 'next' ? page + 1 : Number(target);
  page = Math.min(Math.max(1, next || 1), pageCount);
  render();
  // 翻页后回到列表顶部，否则停在上一页末尾的半屏空白处
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  contentEl.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
}

function setPageSize(size) {
  pageSize = size;
  page = 1;
  render();
}

function matchFamily(family, keywords) {
  if (keywords.length === 0) return true;
  // 跨书归并后一个族可能有多个版本，任一版本命中就算命中，搜索不会漏掉别名写法
  return (family.variants || []).some(({ method: m }) => {
    const hay = `${m.title || ''} ${m.summary || ''} ${m.when || ''}`.toLowerCase();
    return keywords.every(k => hay.includes(k));
  });
}

function render() {
  const keywords = query.toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = allFamilies.filter((family) => {
    if (focusKey) return family.key === focusCardKey;
    if (bookFilter && !(family.variants || []).some(v => v.slug === bookFilter)) return false;
    return matchFamily(family, keywords);
  });

  const slice = paginate(filtered, page, pageSize);
  page = slice.page;
  pageCount = slice.pageCount;

  const range = filtered.length > pageSize
    ? ` · 当前第 <strong>${slice.start + 1}–${slice.start + slice.items.length}</strong> 个`
    : '';
  metaEl.innerHTML = focusCardKey
    ? '已定位到 1 个方法 · 出自术语库反查'
    : (query || bookFilter
      ? `筛选出 <strong>${filtered.length}</strong> 条方法`
      : `共 <strong>${filtered.length}</strong> 条方法`) + range;

  if (filtered.length === 0) {
    contentEl.innerHTML = `<div class="lib-empty"><div class="big">没有匹配的方法</div><div>换个关键词或切换「全部书」试试</div></div>`;
    syncToggleLabel();
    updatePager(pagerEl, pagerUi, { page, pageCount, pageSize, total: 0 });
    return;
  }

  contentEl.innerHTML = `
    <div class="method-list">
      ${slice.items.map(family => renderCard(family)).join('')}
    </div>
  `;
  syncToggleLabel();

  updatePager(pagerEl, pagerUi, { page, pageCount, pageSize, total: filtered.length });
}

function renderCard(family) {
  const primary = (family.variants || [])[0] || { method: {} };
  const m = primary.method || {};
  const key = family.key || `${primary.slug}::${primary.methodId}`;
  const open = openSet.has(key) ? ' open' : '';
  const focus = focusCardKey && key === focusCardKey ? ' is-focus' : '';
  const multi = (family.variants || []).length > 1;
  const steps = Array.isArray(m.steps) ? m.steps : [];
  const limits = Array.isArray(m.limits) ? m.limits.filter(Boolean) : [];

  // 出处：单本时就是章节链接；跨书归并后一个族可能有多个版本，逐本列出并标注书名
  const sourceBits = (family.variants || []).map(v => {
    const unit = v.method?.links?.unit || '';
    const unitTitle = unit ? unitIndex.get(`${v.slug}::${unit}`) : '';
    const label = unitTitle || v.bookTitle;
    const link = unit
      ? `<a href="/book/${encodeURIComponent(v.slug)}/read/${withC() ? `?${withC()}` : ''}#${encodeURIComponent(unit)}">${escapeHtml(label)}</a>`
      : escapeHtml(label);
    return multi ? `${link}<span class="source-book">${escapeHtml(v.bookTitle)}</span>` : link;
  });

  // 术语按族收集：不同书的同一方法可能挂不同条目，按文本去重后一次列出
  const termNames = [];
  for (const v of (family.variants || [])) {
    for (const id of (v.method?.links?.terms || [])) {
      const t = termIndex.get(`${v.slug}::${id}`);
      if (t && !termNames.includes(t)) termNames.push(t);
    }
  }

  const limitsHtml = limits.length ? `
        <div class="method-limits">
          <ul>${limits.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
        </div>` : '';
  const linksHtml = (sourceBits.length || termNames.length) ? `
        <div class="method-links">
          ${sourceBits.length ? `
          <div class="link-row">
            <span class="link-label">出处</span>
            <span class="link-value">${sourceBits.join('<br>')}</span>
          </div>` : ''}
          ${termNames.length ? `
          <div class="link-row">
            <span class="link-label">涉及术语</span>
            <span class="link-value term-chips">${termNames.map(t => `<span class="term-chip">${escapeHtml(t)}</span>`).join('')}</span>
          </div>` : ''}
        </div>` : '';
  const sideHtml = (limitsHtml || linksHtml)
    ? `<div class="method-side">${limitsHtml}${linksHtml}</div>`
    : '';
  return `
    <article class="method-card${open}${focus}" data-key="${escapeHtml(key)}"${focus ? ' tabindex="-1"' : ''}>
      <header class="method-head" role="button" tabindex="0" aria-expanded="${openSet.has(key)}">
        <h3 class="method-title">${escapeHtml(m.title || m.id || '(未命名方法)')}</h3>
        ${multi ? `<span class="book-count">${family.variants.length} 本书</span>` : ''}
        <span class="steps-count">${steps.length} 步</span>
        <span class="chevron">▶</span>
      </header>
      <div class="method-intro">
        ${m.when ? `<p class="method-when">${escapeHtml(m.when)}</p>` : ''}
      </div>
      <div class="method-body">
        ${steps.length ? `
        <ol class="steps">
          ${steps.map(s => `
            <li>
              <div class="step-action">${escapeHtml(s.action || '')}</div>
              <div class="step-io">
                ${s.input ? `<span><b>输入</b> ${escapeHtml(s.input)}</span>` : ''}
                ${s.output ? `<span><b>产出</b> ${escapeHtml(s.output)}</span>` : ''}
                ${s.check ? `<span><b>检查</b> ${escapeHtml(s.check)}</span>` : ''}
              </div>
            </li>`).join('')}
        </ol>` : '<p class="method-when" style="padding:0;">该卡片无分步流程（可能为概念型方法）</p>'}
        ${sideHtml}
      </div>
    </article>
  `;
}

init();
